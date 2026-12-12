import { expect, test } from "bun:test";
import { suggestionRequest, suggestionScope } from "../src/domains/navigation/query/remoteSuggestions";
import { defaultUiPreferences, loadUiPreferences, reduceUiPreferences } from "../src/domains/settings/lib/uiPreferences";

test("only explicit opt-in on a known regular tab permits online suggestions", async () => {
  expect(defaultUiPreferences.remoteSuggestions).toBe(false);
  for (const remoteSuggestions of [undefined, "true", 1, null]) {
    const saved = await loadUiPreferences(async () => JSON.stringify({ ...defaultUiPreferences, remoteSuggestions }));
    expect(saved.remoteSuggestions).toBe(false);
  }
  const optedIn = reduceUiPreferences(defaultUiPreferences, { type: "setRemoteSuggestions", enabled: true });
  expect((await loadUiPreferences(async () => JSON.stringify(optedIn))).remoteSuggestions).toBe(true);
  expect(suggestionScope(true, null)).toBeUndefined();
  expect(suggestionScope(true, { id: "private", private: true })).toBeUndefined();
  expect(suggestionScope(false, { id: "regular" })).toBeUndefined();
  expect(suggestionScope(true, { id: "regular" })).toBe("regular");
});

test("addresses, keyword searches and unsupported engines stay local", () => {
  const sites = [{ id: "s1", keyword: "docs", label: "Docs", urlTemplate: "https://example.com/?q=%s" }];
  for (const text of ["", "x", "12", "localhost", "example.com", "https://example.com/path", "user@example.com", "192.168.0.1", "복사/붙여넣기", "doc", "docs", "DOCS private", "x".repeat(101)])
    expect(suggestionRequest("google", text, sites)).toBeUndefined();
  expect(suggestionRequest("site:s1", "coffee", sites)).toBeUndefined();
  for (const [engine, host] of [["google", "suggestqueries.google.com"], ["naver", "ac.search.naver.com"], ["duckduckgo", "duckduckgo.com"]] as const) {
    const url = new URL(suggestionRequest(engine, "커피 맛집")!.url);
    expect(url.origin).toBe(`https://${host}`);
    expect(url.searchParams.get("q")).toBe("커피 맛집");
  }
});

test("address input sends only opted-in queries, keeps local rows first and treats results as search text", () => {
  const result = Bun.spawnSync([process.execPath, "tests/fixtures/address-box.tsx", "remote"], {
    cwd: `${import.meta.dir}/..`, stdout: "pipe", stderr: "pipe",
  });
  expect({ code: result.exitCode, output: result.stderr.toString() }).toEqual({ code: 0, output: "" });
}, 10000);
