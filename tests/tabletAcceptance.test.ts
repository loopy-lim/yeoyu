import { expect, test } from "bun:test";
import { tabletChecks, verifyTabletReport } from "../scripts/tablet-acceptance";

const candidate = { source: "a".repeat(40), sha256: "b".repeat(64), packageId: "ll3.kr.yeoyu.acceptance" };
const report = () => ({
  ...candidate, checkedAt: "2026-12-01",
  device: { physicalTablet: true, model: "Test tablet", android: "16", keyboard: "USB", ime: "Test IME", talkBack: "16" },
  checks: Object.fromEntries(tabletChecks.map((check) => [check, "pass"])),
});

test("tablet release evidence must match the exact APK, source and install slot", () => {
  expect(verifyTabletReport(report(), candidate)).toMatchObject(candidate);
  for (const [field, value] of Object.entries({ source: "c".repeat(40), sha256: "d".repeat(64), packageId: "ll3.kr.yeoyu" }))
    expect(() => verifyTabletReport({ ...report(), [field]: value }, candidate)).toThrow("does not match");
});

test("emulators, missing device details, or any skipped check cannot approve release", () => {
  const tested = report();
  expect(() => verifyTabletReport({ ...tested, device: { ...tested.device, physicalTablet: false } }, candidate)).toThrow("physical device");
  expect(() => verifyTabletReport({ ...tested, device: { ...tested.device, talkBack: "" } }, candidate)).toThrow("device");
  expect(() => verifyTabletReport({ ...tested, checkedAt: "2026-02-31" }, candidate)).toThrow("valid checkedAt");
  for (const check of tabletChecks) {
    expect(() => verifyTabletReport({ ...tested, checks: { ...tested.checks, [check]: "blocked" } }, candidate)).toThrow(check);
    const incomplete = report();
    delete incomplete.checks[check];
    expect(() => verifyTabletReport(incomplete, candidate)).toThrow(check);
  }
});
