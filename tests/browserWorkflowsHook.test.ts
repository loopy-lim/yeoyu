import { expect, test } from "bun:test";
import { fileURLToPath, URL } from "node:url";

for (const [scenario, fixture, ...args] of [
  ["preview awaiting the link survives settings restore", "context", "consume"],
  ["preview awaiting tab creation survives settings restore", "context", "create"],
  ["app return retries unread settings before saving or opening queued links", "retry"],
  ["returns during a pending settings read coalesce into one retry on failure", "retry", "pending"],
]) {
  test(scenario, () => {
    const result = Bun.spawnSync([process.execPath, fileURLToPath(new URL(`./fixtures/browser-workflows-${fixture}.tsx`, import.meta.url)), ...args]);
    if (result.exitCode !== 0) throw Error(result.stderr.toString());
  });
}

test("startup session warnings arrive before the ready gate and listeners end with the hook", () => {
  const result = Bun.spawnSync([process.execPath, fileURLToPath(new URL("./fixtures/browser-workflows-hook.tsx", import.meta.url))], { stdout: "pipe", stderr: "pipe" });
  if (result.exitCode !== 0) throw Error(result.stderr.toString());
  expect(JSON.parse(result.stdout.toString())).toEqual({ startupWarningDelivered: true, readyGate: true, listenerReleased: true });
});
