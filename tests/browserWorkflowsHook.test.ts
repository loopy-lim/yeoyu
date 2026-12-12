import { expect, test } from "bun:test";
import { fileURLToPath, URL } from "node:url";

function runFixture(fixture: string, ...args: string[]) {
  const path = fileURLToPath(new URL(`./fixtures/browser-workflows-${fixture}.tsx`, import.meta.url));
  const result = Bun.spawnSync([process.execPath, path, ...args]);
  if (result.exitCode !== 0) throw Error(result.stderr.toString());
  return result.stdout.toString();
}

test("preview awaiting the link survives settings restore", () => {
  runFixture("context", "consume");
});

test("preview awaiting tab creation survives settings restore", () => {
  runFixture("context", "create");
});

for (const [timing, when] of [["after", "after a failed read"], ["pending", "during a pending read"]]) {
  for (const [mode, target] of [["tab", "regular tabs"], ["card", "Little Arc"]]) {
    test(`one return ${when} restores queued links in ${target}`, () => {
      runFixture("retry", timing, mode, "once");
    });
    test(`two returns ${when} coalesce into one retry for ${target}`, () => {
      runFixture("retry", timing, mode, "twice");
    });
  }
}

test("cold and warm external deliveries allocate in the target context without Little Arc", () => {
  runFixture("retry", "pending", "card", "once", "routes");
});

test("startup session warnings arrive before the ready gate and listeners end with the hook", () => {
  expect(JSON.parse(runFixture("hook"))).toEqual({ startupWarningDelivered: true, readyGate: true, listenerReleased: true });
});
