import { join } from "node:path";

export const tabletChecks = [
  "spaceSwitchAndSplit", "backgroundResume", "processRestart",
  "normalTabsActiveSpaceAndSavedSplit", "privateTabsNotRestored",
  "recentlyClosedTabs", "koreanHardwareIme", "keyboardFocus", "talkBack",
] as const;

type Candidate = { source: string; sha256: string; packageId: string };

export function verifyTabletReport(report: unknown, candidate: Candidate) {
  if (typeof report !== "object" || report === null) throw Error("Invalid tablet acceptance report");
  const { source, sha256, packageId, device, checkedAt, checks } = report as Record<string, unknown>;
  if (source !== candidate.source || sha256 !== candidate.sha256 || packageId !== candidate.packageId)
    throw Error("Tablet acceptance report does not match the checkout and APK");
  if (!device || typeof device !== "object") throw Error("Tablet device details are required");
  const { model, android, keyboard, ime, talkBack, physicalTablet } = device as Record<string, unknown>;
  if (physicalTablet !== true || ![model, android, keyboard, ime, talkBack].every(
    (value) => typeof value === "string" && value.trim().length > 0,
  )) throw Error("Tablet acceptance requires physical device, Android, keyboard, IME and TalkBack details");
  if (typeof checkedAt !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(checkedAt) ||
      !Number.isFinite(Date.parse(checkedAt)) || new Date(checkedAt).toISOString().slice(0, 10) !== checkedAt)
    throw Error("Tablet acceptance requires a valid checkedAt date (YYYY-MM-DD)");
  for (const check of tabletChecks) {
    if (!checks || typeof checks !== "object" || (checks as Record<string, unknown>)[check] !== "pass")
      throw Error(`Tablet acceptance check must pass: ${check}`);
  }
  return { ...candidate, device: { model, android, keyboard, ime, talkBack }, checkedAt };
}

export async function validateTabletAcceptance(env: Record<string, string | undefined>) {
  const apk = env.YEORYU_ACCEPTANCE_APK;
  const report = env.YEORYU_ACCEPTANCE_REPORT;
  if (!apk || !report) throw Error("Distribution requires YEORYU_ACCEPTANCE_APK and YEORYU_ACCEPTANCE_REPORT");
  const status = Bun.spawnSync(["git", "status", "--porcelain"]);
  const revision = Bun.spawnSync(["git", "rev-parse", "HEAD"]);
  if (status.exitCode !== 0 || status.stdout.toString().trim() || revision.exitCode !== 0)
    throw Error("Distribution requires a clean source checkout matching the tablet acceptance report");
  const sdk = env.ANDROID_HOME ?? env.ANDROID_SDK_ROOT;
  if (!sdk) throw Error("Tablet acceptance APK validation requires ANDROID_HOME");
  const aapt = join(sdk, "build-tools/37.0.0/aapt");
  const badging = Bun.spawnSync([aapt, "dump", "badging", apk]);
  const output = badging.stdout.toString();
  const packageId = /^package: name='([^']+)'/m.exec(output)?.[1];
  if (badging.exitCode !== 0 || !packageId || !/^ll3\.kr\.yeoyu\.acceptance(?:\.[a-z][a-z0-9_]{0,39})?$/.test(packageId) ||
      !/^native-code:.*'arm64-v8a'/m.test(output))
    throw Error("Tablet acceptance requires a separate-slot Acceptance APK with arm64-v8a");
  const manifest = Bun.spawnSync([aapt, "dump", "xmltree", apk, "AndroidManifest.xml"]);
  const source = revision.stdout.toString().trim();
  const embeddedSource = /A: android:name\(0x[0-9a-f]+\)="ll3\.kr\.yeoyu\.acceptance\.source"[^\n]*\n\s*A: android:value\(0x[0-9a-f]+\)="git:([a-f0-9]{40})"/.exec(manifest.stdout.toString())?.[1];
  if (manifest.exitCode !== 0 || embeddedSource !== source)
    throw Error("Acceptance APK was not built from the current clean checkout");
  const hash = new Bun.CryptoHasher("sha256");
  for await (const chunk of Bun.file(apk).stream()) hash.update(chunk);
  return verifyTabletReport(await Bun.file(report).json(), {
    source, sha256: hash.digest("hex"), packageId,
  });
}
