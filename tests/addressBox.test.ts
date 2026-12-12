import { expect, test } from "bun:test";

test("Quick Open distinguishes free text, tab selection, site search and dismissal", () => {
  const result = Bun.spawnSync(
    [process.execPath, "tests/fixtures/address-box.tsx", "quick-open"],
    { cwd: `${import.meta.dir}/..`, stdout: "pipe", stderr: "pipe" }
  );
  expect({ code: result.exitCode, output: result.stderr.toString() }).toEqual({
    code: 0,
    output: "",
  });
});

test("keyboard selection stays inside a short address result viewport", () => {
  const result = Bun.spawnSync(
    [process.execPath, "tests/fixtures/address-box.tsx"],
    {
      cwd: `${import.meta.dir}/..`,
      stdout: "pipe",
      stderr: "pipe",
    }
  );
  expect({ code: result.exitCode, output: result.stderr.toString() }).toEqual({
    code: 0,
    output: "",
  });
});

test("rapid native direction keys accumulate before same-batch Enter", () => {
  const result = Bun.spawnSync(
    [process.execPath, "tests/fixtures/address-box.tsx", "rapid"],
    {
      cwd: `${import.meta.dir}/..`,
      stdout: "pipe",
      stderr: "pipe",
    }
  );
  expect({ code: result.exitCode, output: result.stderr.toString() }).toEqual({
    code: 0,
    output: "",
  });
});

test("a fresh address presentation restores native focus after retained-input blur", () => {
  const result = Bun.spawnSync(
    [process.execPath, "tests/fixtures/address-box.tsx", "presentation"],
    {
      cwd: `${import.meta.dir}/..`,
      stdout: "pipe",
      stderr: "pipe",
    }
  );
  expect({ code: result.exitCode, output: result.stderr.toString() }).toEqual({
    code: 0,
    output: "",
  });
});

test("keyboard-invoked editors start an IME session for hardware composition", () => {
  const result = Bun.spawnSync(
    [process.execPath, "tests/fixtures/address-box.tsx", "ime"],
    {
      cwd: `${import.meta.dir}/..`,
      stdout: "pipe",
      stderr: "pipe",
    }
  );
  expect({ code: result.exitCode, output: result.stderr.toString() }).toEqual({
    code: 0,
    output: "",
  });
});
