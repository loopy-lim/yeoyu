import assert from "node:assert/strict";
import { mock } from "bun:test";
import React, { useMemo, useSyncExternalStore } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import type { Snapshot } from "@generated/types";
import { BrowserController, type BrowserCommands } from "../../src/app/lib/BrowserController";
import type { BrowserToolsConfig } from "../../src/app/lib/browserWorkflows";
import { partitionTabs } from "../../src/domains/tabs/lib/tabArchive";
import { batchCloseTargets } from "../../src/domains/workspaces/lib/sidebarModel";
import { paneIds } from "../../src/domains/workspaces/lib/splitLayout";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
mock.module("react-native", () => ({ AppState: { addEventListener: () => ({ remove() {} }) } }));
const { useTabArchive } = await import("../../src/domains/tabs/hooks/useTabArchive");
const panes = process.argv[2] === "panes";
const now = Date.now();
const ids = ["active", "old", "side", "tail", "window", "keep"];
let domain: Snapshot = {
  version: 1, revision: 0, activeTabId: "active", activeWorkspaceId: "one", keyBindings: [],
  workspaces: [{ id: "one", name: "One" }],
  tabs: ids.map(id => ({ id, title: id, workspaceId: "one", url: `https://${id}.example/`, updatedAt: 1 })),
};
const config: BrowserToolsConfig = {
  schema: 1, restoreSessions: true, trackingProtection: "standard", textScale: 1,
  sites: [{ origin: "https://keep.example", keepAlive: true, desktop: true, trackingProtection: null }],
};
const split = { first: "active", second: "side", gridTail: ["tail"] };
const transitions: string[] = [];
const history: string[][] = [];
let saved = "";
const exclusions: string[][] = [];
const fallback = (input: { excludedTabIds?: string[] | null }) => {
  const excludedTabIds = input.excludedTabIds ?? [];
  exclusions.push(excludedTabIds);
  domain = { ...domain, activeTabId: excludedTabIds.includes("old") ? "keep" : "old" };
  return domain;
};
const commands: Partial<BrowserCommands> = {
  ready: async () => {}, browserSnapshot: async () => domain,
  tabClose: async input => {
    domain = { ...domain, tabs: domain.tabs.filter(t => t.id !== input.tabId) };
    return fallback(input);
  },
  workspaceActivate: async input => fallback(input),
  workspaceRemove: async input => fallback(input),
  tabsHidden: async ({ tabIds }) => {
    domain = { ...domain, tabs: domain.tabs.map(t => tabIds.includes(t.id) ? { ...t, updatedAt: now } : t) };
    return domain;
  },
};
const controller = new BrowserController(commands as BrowserCommands, {
  readSnapshot: async () => null, saveSnapshot: async json => { saved = json; },
  configureKeys() {}, reconcileTabs() {},
  prepareTabTransition: async (_, next) => { if (next) transitions.push(next); },
});
await controller.initialize();
controller.subscribe(() => transitions.push(controller.snapshot!.activeTabId!));
const app = await Bun.file(`${import.meta.dir}/../../src/App.tsx`).text();
const block = (start: string, end: string) => {
  const from = app.indexOf(start);
  const to = app.indexOf(end, from);
  assert.ok(from >= 0 && to > from, start);
  return app.slice(from, to);
};
const body = new Bun.Transpiler({ loader: "tsx" }).transformSync(`function actions(state, validSplit) {
  const active = state.tabs.find(tab => tab.id === state.activeTabId);
  const ui = {tabArchiveDays: 1}, windowTabsLoaded = true, windowedTabs = ["window"], playing = [];
  const selectedTabIds = new Set(${panes ? "[]" : '["active", "side"]'}), target = active?.id, linkPreview = null;
  const haptic = () => {}, setFocused = haptic, setSplitLayout = haptic, exitSelectionMode = haptic;
  const closedTabs = { remember: haptic };
  ${block("const fullscreenPaneIds =", "const fullscreen =")}
  ${block("const { open: openTabs, archived }", "const suggestionSources =")}
  ${block("const closeTab = (tabId:", "const openPanel =")}
  ${block("const closeSelectedTabs =", "const moveSelectedTabs =")}
  ${block("const switchSpace =", "const stepSpace =")}
  return { archived, closeSelectedTabs, switchSpace };
}`);
const queued: Promise<unknown>[] = [];
const actions = new Function("controller", "browser", "useMemo", "useTabArchive", "batchCloseTargets", "paneIds", "run", "setError", `${body}; return actions;`)(
  controller, { config }, useMemo, useTabArchive, batchCloseTargets, paneIds, (work: Promise<unknown>) => queued.push(work), assert.fail,
);
let latest!: { archived: Snapshot["tabs"]; closeSelectedTabs(): void; switchSpace(id: string): void };
function Scene({ shown }: { shown: boolean }) {
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  latest = actions(state, shown ? split : null);
  history.push(latest.archived.map(t => t.id));
  return null;
}
let tree!: ReactTestRenderer;
try {
  await act(() => { tree = create(<Scene shown />); });
  assert.deepEqual(history.at(-1), ["old"]);
  if (panes) {
    await act(() => tree.update(<Scene shown={false} />));
    await controller.flush();
    assert.ok(history.every(row => row.join() === "old"), JSON.stringify(history));
    const restarted: Snapshot = JSON.parse(saved);
    const hidden = (time: number) => partitionTabs(restarted.tabs, 1, time, new Set(["active", "window"]), config.sites).archived.map(t => t.id);
    assert.deepEqual(hidden(now + 86_399_999), ["old"]);
    assert.deepEqual(hidden(now + 86_400_000), ["old", "side", "tail"]);
  } else {
    await act(async () => {
      latest.closeSelectedTabs();
      latest.switchSpace("other");
      await Promise.all(queued);
      await controller.applyExtensionTabRequest("tail", "close", async () => true);
      await controller.removeWorkspace("other");
    });
    assert.ok(!transitions.includes("old"), JSON.stringify(transitions));
    assert.equal(exclusions.length, 5);
    for (const ids of exclusions) assert.deepEqual(ids.sort(), ["old", "window"]);
  }
} finally {
  await act(() => tree.unmount());
}
