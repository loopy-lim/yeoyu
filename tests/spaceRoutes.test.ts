import { expect, test } from "bun:test";
import { defaultUiPreferences, loadUiPreferences, reduceUiPreferences, saveUiPreferences } from "../src/domains/settings/lib/uiPreferences";
import { normalizeRoutePattern, orderedRoutes, routeForUrl, sanitizeSpaceRoutes } from "../src/domains/workspaces/lib/spaceRoutes";

const rules = sanitizeSpaceRoutes([
  { pattern: "*.example.com", workspaceId: "work" },
  { pattern: "*.docs.example.com", workspaceId: "docs" },
  { pattern: "STATUS.EXAMPLE.COM", workspaceId: "status" },
  { pattern: "old.example.com", workspaceId: "removed" },
]);
const live = orderedRoutes(rules, ["work", "docs", "status"].map(id => ({ id })));

test("destination highlighting and the saved rule follow the same selection", () => {
  const result = Bun.spawnSync([process.execPath, `${import.meta.dir}/fixtures/space-route-settings.tsx`]);
  if (result.exitCode !== 0) throw Error(result.stderr.toString());
});

test("the most specific live HTTP(S) hostname rule wins", () => {
  for (const [url, target] of [
    ["https://STATUS.Example.COM.:9443/p?q=1#state", "status"],
    ["http://a.b.docs.example.com/", "docs"], ["https://docs.example.com/", "work"],
    ["https://old.example.com/", "work"],
    ["https://a.example.com/search?q=one|two#state={tab:1}", "work"],
    ["https://a.example.com/search?q=C:\\path", "work"],
  ]) expect(routeForUrl(url, live)).toBe(target);
  for (const url of ["https://example.com", "https://notexample.com", "https://a.example.com.other/", "https://@a.example.com/",
    "https://a.example.com@other.com/", "https://n:p@a.example.com/", "https://a.example.com:65536/", "//a.example.com/",
    "javascript:https://a.example.com/", "https://a.example.com\\@other.com", "https://a.example.com\n"])
    expect(routeForUrl(url, live)).toBeUndefined();
});

test("international host rules use the ASCII form matched by the URL parser", () => {
  expect(normalizeRoutePattern("bücher.example")).toBeNull();
  expect(normalizeRoutePattern("not_a_host.example")).toBeNull();
  const rules = sanitizeSpaceRoutes([{ pattern: "XN--BCHER-KVA.example", workspaceId: "books" }]);
  expect(routeForUrl("https://bücher.example/", rules)).toBe("books");
});

test("international hosts match through their ASCII form with exact and longest-match precedence", () => {
  const live = orderedRoutes(sanitizeSpaceRoutes([
    { pattern: "*.example.com", workspaceId: "work" },
    { pattern: "xn--bcher-kva.example.com", workspaceId: "docs" },
    { pattern: "*.xn--bcher-kva.example.com", workspaceId: "status" },
    { pattern: "xn--fa-hia.de", workspaceId: "sharp" },
    { pattern: "*.xn--bj0bj06e.kr", workspaceId: "kr" },
  ]), ["work", "docs", "status", "sharp", "kr"].map(id => ({ id })));
  for (const [url, target] of [
    ["https://bücher.example.com/", "docs"], ["https://a.BÜCHER.Example.com.:8443/p", "status"],
    ["https://other.bücher.example.com/", "status"],
    ["https://a.한글.KR/", "kr"], ["https://faß.de/", "sharp"],
  ] as [string, string][]) expect(routeForUrl(url, live)).toBe(target);
  for (const url of ["https://한글.kr/", "https://fass.de/", "https://xn--bcher-kva.example.com@evil.com/", "https://user@bücher.example.com/",
    "https://xn--a.example.com/", "https://bücher..example.com/"])
    expect(routeForUrl(url, live)).toBeUndefined();
});

test("saved rules round-trip; malformed or duplicate records do not disable valid rules", async () => {
  for (const pattern of ["https://example.com", "*example.com", "example..com", "*.a:443", "a*.example.com", "a.example.com/path", ""]) expect(normalizeRoutePattern(pattern)).toBeNull();
  const ui = reduceUiPreferences(defaultUiPreferences, { type: "setSpaceRoutes", rules });
  let json = "";
  await saveUiPreferences(async value => { json = value; }, ui);
  const stored = JSON.parse(json);
  stored.spaceRoutes.unshift(null, { pattern: "**.", workspaceId: "work" });
  stored.spaceRoutes.push({ pattern: "*.example.com", workspaceId: "status" });
  expect((await loadUiPreferences(async () => JSON.stringify(stored))).spaceRoutes).toEqual(rules);
  expect((await loadUiPreferences(async () => JSON.stringify({ ...stored, spaceRoutes: {} }))).spaceRoutes).toEqual([]);
});
