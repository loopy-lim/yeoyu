import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import type { Tab } from "@generated/types";
import { NEW_TAB_URL } from "@/domains/tabs/constants/tabDefaults";
import { useClosedTabs } from "@/domains/tabs/hooks/useClosedTabs";
import { closedTabKey, groupClosedTabs, parseClosedTabs, rememberClosedTab, toClosedTab } from "@/domains/tabs/lib/recentlyClosedTabs";

function tab(id: string, attrs: Partial<Tab> = {}): Tab {
  return { id, title: id, url: `https://${id}.test`, workspaceId: "work", ...attrs };
}

test("recently closed tabs keep 12 distinct Space/URL pairs and exclude private and saved rows", () => {
  for (const excluded of [
    undefined, tab("private", { private: true }), tab("fav", { favorite: true }),
    tab("pin", { pinned: true }), tab("panel", { panel: true }), tab("blank", { url: NEW_TAB_URL }),
  ]) expect(toClosedTab(excluded)).toBeUndefined();
  let entries = Array.from({ length: 14 }, (_, i) => toClosedTab(tab(`tab-${i}`))!)
    .reduce(rememberClosedTab, []);
  expect(entries.map(({ title }) => title)).toEqual(Array.from({ length: 12 }, (_, i) => `tab-${13 - i}`));
  const other = toClosedTab(tab("tab-13", { workspaceId: "other", customTitle: "My page" }))!;
  entries = rememberClosedTab(entries, other);
  entries = rememberClosedTab(entries, other);
  expect(entries.filter(({ url }) => url === other.url)).toEqual([other, toClosedTab(tab("tab-13"))!]);
  expect(parseClosedTabs(JSON.stringify([null, { ...other, private: true }, { ...other, url: "javascript:alert(1)" }, ...entries]))).toEqual(entries);
  const workspaces = [{ id: "work", name: "Renamed" }, { id: "other", name: "Other" }];
  expect(groupClosedTabs(entries, workspaces, "work").map(({ name }) => name)).toEqual(["Renamed", "Other"]);
  expect(groupClosedTabs(entries, workspaces.slice(0, 1), "work")[1]).toEqual({ id: null, name: undefined, rows: [other] });
});

test("a close queued during hydration persists only on success and survives remount; a failed reopen preserves it", async () => {
  const directory = await mkdtemp(join(tmpdir(), "yeoyu-closed-tabs-"));
  const path = join(directory, "entries.json");
  const previous = toClosedTab(tab("old"))!;
  const recovered = toClosedTab(tab("recover"))!;
  await Bun.write(path, JSON.stringify([previous]));
  const hydration = Promise.withResolvers<void>();
  let readComplete = Promise.withResolvers<void>();
  const read = async () => {
    await hydration.promise;
    const json = await Bun.file(path).text();
    readComplete.resolve();
    return json;
  };
  const save = async (json: string) => { await Bun.write(path, json); };
  let history!: ReturnType<typeof useClosedTabs>;
  let root: ReactTestRenderer | undefined;
  function Scene() { history = useClosedTabs(read, save); return null; }
  const actState = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  try {
    await act(() => { root = create(<Scene />); });
    expect(history.entries).toBeNull();
    await act(async () => {
      const recorded = history.remember(tab("recover"), Promise.resolve());
      const rejected = history.remember(tab("failed"), Promise.reject(Error("close failed"))).catch((error) => error);
      await history.remember(tab("private", { private: true }), Promise.resolve());
      hydration.resolve();
      await recorded;
      expect(await rejected).toEqual(Error("close failed"));
    });
    expect(parseClosedTabs(await Bun.file(path).text())).toEqual([recovered, previous]);
    await act(() => { root?.unmount(); });
    readComplete = Promise.withResolvers<void>();
    await act(() => { root = create(<Scene />); });
    await act(() => readComplete.promise);
    expect(history.entries).toEqual([recovered, previous]);
    await act(async () => {
      await expect(history.reopen(closedTabKey(previous), async () => { throw Error("open failed"); })).rejects.toThrow("open failed");
    });
    expect(history.entries).toEqual([recovered, previous]);
    const opened: string[] = [];
    await act(async () => {
      const reopen = () => history.reopen(closedTabKey(previous), async ({ url }) => { opened.push(url); });
      await Promise.all([reopen(), reopen()]);
    });
    expect(opened).toEqual([previous.url]);
    expect(parseClosedTabs(await Bun.file(path).text())).toEqual([recovered]);
    await act(async () => { expect(await history.clear()).toBe(true); });
    expect(parseClosedTabs(await Bun.file(path).text())).toEqual([]);
  } finally {
    await act(() => root?.unmount());
    if (actState) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actState);
    else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
    await rm(directory, { recursive: true });
  }
});
