import { expect, test } from "bun:test";
import type { Tab } from "@generated/types";
import { partitionTabs } from "../src/domains/tabs/lib/tabArchive";
import { defaultUiPreferences, loadUiPreferences, reduceUiPreferences } from "../src/domains/settings/lib/uiPreferences";

test.each(["panes", "fallback"])("archive lifecycle: %s", mode => {
  const result = Bun.spawnSync([process.execPath, "tests/fixtures/tab-archive-lifecycle.tsx", mode], {
    cwd: `${import.meta.dir}/..`, stdout: "pipe", stderr: "pipe",
  });
  if (result.exitCode) throw Error(result.stderr.toString());
});

test("the memory settings category is searchable by archive in both languages", async () => {
  const app = await Bun.file(`${import.meta.dir}/../src/App.tsx`).text();
  const keywords = app.match(/id: "advanced",[^}]*?keywords:\s*"([^"]+)"/)?.[1];
  expect(keywords).toContain("archive");
  expect(keywords).toContain("보관");
});

const now = 1_800_000_000_000;
const week = 7 * 86_400_000;
const tab: Tab = {
  id: "stale", title: "Page 1", url: "https://example.com/a", workspaceId: "work",
  customTitle: "Notes", updatedAt: BigInt(now - week),
};
const group = (tabs: Tab[], clock = now) => partitionTabs(tabs, 7, clock, new Set(["active", "split", "window", "audio"]), [{ origin: "https://keep.example.com", keepAlive: true }]);

test("archive marks only inactive pages at the deadline and returns the exact original tabs", () => {
  const other = { ...tab, id: "other", updatedAt: now - week + 1 };
  const input = [tab, other];
  expect(group(input, now - 1).archived).toEqual([]);
  const { open, archived } = group(input);
  expect(open).toEqual([other]);
  expect(archived[0]).toBe(tab);
  expect(group(input, now + 1).archived).toEqual(input);
  expect(group([{ ...tab, updatedAt: now }, other]).archived).toEqual([]);
  expect(partitionTabs(input, 0, now, new Set(), []).open).toBe(input);
});

test("protected, unknown-age and malformed tabs never enter the archive", () => {
  const protectedPages = [
    { private: true }, { favorite: true }, { pinned: true }, { panel: true }, { suspended: true },
    { bookmarkId: "mark" }, { updatedAt: 0 }, { updatedAt: undefined }, { updatedAt: NaN }, { updatedAt: now + week },
    { url: "https://keep.example.com/path" }, { url: "about:blank" }, { url: "not a URL" },
    ...["active", "split", "window", "audio"].map(id => ({ id })),
  ].map((patch, index) => ({ ...tab, id: `p${index}`, ...patch }));
  expect(group(protectedPages).open).toEqual(protectedPages);
  expect(group(protectedPages).archived).toEqual([]);
});

test("old and invalid settings default to off and a grid; selected values survive reload", async () => {
  const read = (patch: object) => loadUiPreferences(async () => JSON.stringify({ ...defaultUiPreferences, ...patch }));
  for (const value of [undefined, null, -1, 0.05, 31, "7"]) {
    expect(await read({ tabArchiveDays: value, tabView: "unknown" })).toMatchObject({ tabArchiveDays: 0, tabView: "grid" });
  }
  const list = reduceUiPreferences(defaultUiPreferences, { type: "setTabView", view: "list" });
  for (const days of [1, 7, 30] as const) {
    const saved = reduceUiPreferences(list, { type: "setTabArchiveDays", days });
    expect(await read(saved)).toMatchObject({ tabArchiveDays: days, tabView: "list" });
  }
});
