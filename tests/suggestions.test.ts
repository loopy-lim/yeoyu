import { expect, test } from "bun:test";
import {
  matchSiteSearchKeyword,
  normalizeInput,
  searchEngineOptions,
  suggest,
} from "../src/domains/navigation/query/suggestions";
import { matchingCommands } from "../src/domains/settings/lib/commandRegistry";

test("addresses with ports and IPv6 are navigated instead of treated as schemes or searches", () => {
  for (const [input, expected] of [
    ["localhost:8080/Docs?q=A", "https://localhost:8080/Docs?q=A"],
    ["example.com:8443/path", "https://example.com:8443/path"],
    ["[::1]:8080/path", "https://[::1]:8080/path"],
    ["localhost", "https://localhost/"],
    ["http://localhost:8080/path", "http://localhost:8080/path"],
    ["mailto:hello@example.com", "mailto:hello@example.com"],
    ["tel:12345", "tel:12345"],
    ["sms:5551234", "sms:5551234"],
    ["geo:37", "geo:37"],
  ])
    expect(normalizeInput(input!, "google")).toBe(expected!);
  expect(normalizeInput("meeting at 10:30", "google")).toBe(
    "https://www.google.com/search?q=meeting%20at%2010%3A30"
  );
});

test("an open tab wins over a duplicate visited link and keeps its identity", () => {
  const rows = suggest("example", {
    favorites: [],
    bookmarks: [],
    tabs: [{ id: "open-1", url: "https://example.com/", title: "Example" }],
    history: [{ url: "https://example.com/", title: "Example", at: 100 }],
  });
  expect(rows).toEqual([
    {
      url: "https://example.com/",
      title: "Example",
      source: "tab",
      tabId: "open-1",
    },
  ]);
});

test("command search matches product words in any order without exposing IDs", () => {
  const pin = {
    id: "pins.toggle",
    title: "Pin or unpin tab",
    keywords: "save bookmark space",
  };
  expect(matchingCommands("pin tab", [pin])).toEqual([pin]);
  expect(matchingCommands("pins.toggle", [pin])).toEqual([]);
  expect(matchingCommands("", [pin])).toEqual([]);
});

import { resolveSiteSearch } from "../src/domains/navigation/query/suggestions";
import type { SiteSearchEntry } from "../src/domains/settings/lib/uiPreferences";

const entries: SiteSearchEntry[] = [
  { id: "s1", keyword: "gh", label: "GitHub", urlTemplate: "https://github.com/search?q=%s" },
  { id: "s2", keyword: "naver", label: "Naver", urlTemplate: "https://search.naver.com/search.naver?query=%s" },
];

test("a custom default receives free text but never overrides addresses or explicit keywords", () => {
  const engines = searchEngineOptions(entries);
  expect(engines.map(({ id }) => id)).toEqual(["google", "naver", "duckduckgo", "site:s1", "site:s2"]);
  const engine = engines[3]!.id;
  expect(normalizeInput("여유 & tabs", engine, entries)).toBe(
    `https://github.com/search?q=${encodeURIComponent("여유 & tabs")}`
  );
  expect(normalizeInput("naver two words", engine, entries)).toBe(
    "https://search.naver.com/search.naver?query=two%20words"
  );
  expect(normalizeInput("example.com", engine, entries)).toBe("https://example.com/");
  expect(normalizeInput("no fallback provider", engine, [])).toBe("");
});

test("a registered keyword routes terms to the site search template", () => {
  expect(resolveSiteSearch("gh rustra", entries)).toBe(
    "https://github.com/search?q=rustra"
  );
  expect(resolveSiteSearch("GH two words here", entries)).toBe(
    "https://github.com/search?q=two%20words%20here"
  );
  expect(resolveSiteSearch("naver 여유 브라우저", entries)).toBe(
    "https://search.naver.com/search.naver?query=%EC%97%AC%EC%9C%A0%20%EB%B8%8C%EB%9D%BC%EC%9A%B0%EC%A0%80"
  );
});

test("input without a keyword match keeps the ordinary address and engine paths", () => {
  expect(resolveSiteSearch("example.com", entries)).toBe(null);
  expect(resolveSiteSearch("gh", entries)).toBe(null);
  expect(resolveSiteSearch("unknown word", entries)).toBe(null);
  expect(normalizeInput("gh react", "google")).toBe(
    "https://www.google.com/search?q=gh%20react"
  );
  expect(normalizeInput("gh react", "google", entries)).toBe(
    "https://github.com/search?q=react"
  );
  expect(normalizeInput("example.com", "google", entries)).toBe(
    "https://example.com/"
  );
});

test("Tab site-search matches an exact keyword or a unique prefix", () => {
  expect(matchSiteSearchKeyword("gh", entries)?.keyword).toBe("gh");
  expect(matchSiteSearchKeyword("nav", entries)?.keyword).toBe("naver");
  expect(matchSiteSearchKeyword("g", entries)?.keyword).toBe("gh");
  expect(matchSiteSearchKeyword("x", entries)).toBe(null);
  expect(matchSiteSearchKeyword("gh react", entries)).toBe(null);
});
