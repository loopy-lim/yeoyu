import { expect, test } from "bun:test";

test("tab overview targets the chosen Space and isolates private tabs from the normal favicon cache", () => {
  const result = Bun.spawnSync([process.execPath, "tests/fixtures/tab-overview.tsx"], {
    cwd: `${import.meta.dir}/..`, stdout: "pipe", stderr: "pipe",
  });
  expect({ code: result.exitCode, output: result.stderr.toString() }).toEqual({ code: 0, output: "" });
});
