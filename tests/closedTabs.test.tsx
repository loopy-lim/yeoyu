import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import type { Tab, Workspace } from "@generated/types";
import { CommandRegistry } from "@/domains/settings/lib/commandRegistry";
import { NEW_TAB_URL } from "@/domains/tabs/constants/tabDefaults";
import { useClosedTabs } from "@/domains/tabs/hooks/useClosedTabs";
import { rememberClosedTab, type ClosedTab } from "@/domains/tabs/lib/recentlyClosedTabs";

function tab(id: string, attrs: Partial<Tab> = {}): Tab {
  return { id, title: id, url: `https://${id}.test`, workspaceId: "work", ...attrs };
}

test("closed tabs keep the newest 12 distinct URLs and exclude private or saved tabs", () => {
  const history = Array.from({ length: 14 }, (_, i) => tab(`tab-${i}`)).reduce(
    (entries, closed) => rememberClosedTab(entries, closed),
    [] as ClosedTab[]
  );
  expect(history.map(({ title }) => title)).toEqual(
    Array.from({ length: 12 }, (_, i) => `tab-${13 - i}`)
  );
  for (const excluded of [
    undefined,
    tab("private", { private: true }),
    tab("favorite", { favorite: true }),
    tab("pin", { pinned: true }),
    tab("blank", { url: NEW_TAB_URL }),
  ]) {
    expect(rememberClosedTab(history, excluded)).toBe(history);
  }
  const first = tab("new-title", { url: "https://tab-3.test", workspaceId: "other" });
  const updated = rememberClosedTab(history, first);
  expect(updated[0]).toEqual({ title: first.title, url: first.url, workspaceId: "other" });
  expect(updated.filter(({ url }) => url === first.url)).toHaveLength(1);
});

type SceneState = { tabs: Tab[]; workspaces: Workspace[] };
const appSource = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
const commandSource = [
  /const closedTabs = useClosedTabs\(state\?\.workspaces\);/,
  /const closeTab = \(tabId: string\) => \{[\s\S]*?\n  \};/,
  /registry\.register\("tab\.close", \(\) => \{[\s\S]*?\n  \}\);/,
  /registry\.register\("tab\.reopen", \(\) => \{[\s\S]*?\n  \}\);/,
].map((pattern) => {
  const match = appSource.match(pattern);
  if (!match) throw new Error(`Missing App command code: ${pattern}`);
  return match[0];
}).join("\n");

test("App close and reopen commands respect the remaining Spaces and never reopen private tabs", async () => {
  const events: (string | [string, string | undefined])[] = [];
  const registry = new CommandRegistry();
  const controller = { close: async (id: string) => { events.push(id); } };
  const createTabAndShow = (url: string, space?: string) => { events.push([url, space]); };
  const configure = new Function(
    "useClosedTabs", "registry", "controller", "createTabAndShow",
    `return (state, target) => {
      const validSplit = null;
      const run = (promise) => void promise;
      ${new Bun.Transpiler({ loader: "ts" }).transformSync(commandSource)}
    };`
  )(useClosedTabs, registry, controller, createTabAndShow) as
    (state: SceneState, target: string) => void;
  function Scene({ state, target }: { state: SceneState; target: string }) {
    configure(state, target);
    return null;
  }
  const tabs = [tab("normal"), tab("lost-space", { workspaceId: "lost" }), tab("private", { private: true })];
  const workspaces = [{ id: "work", name: "Work" }, { id: "lost", name: "Lost" }];
  const actState = Object.getOwnPropertyDescriptor(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  let renderer: ReactTestRenderer | undefined;
  try {
    await act(() => { renderer = create(<Scene state={{ tabs, workspaces }} target="normal" />); });
    expect(registry.execute("tab.close")).toBe(true);
    await act(() => renderer?.update(<Scene state={{ tabs: tabs.slice(1), workspaces }} target="lost-space" />));
    registry.execute("tab.close");
    await act(() => renderer?.update(<Scene state={{ tabs: tabs.slice(2), workspaces: workspaces.slice(0, 1) }} target="private" />));
    registry.execute("tab.close");
    registry.execute("tab.reopen");
    registry.execute("tab.reopen");
    registry.execute("tab.reopen");
    expect(events).toEqual(["normal", "lost-space", "private", ["https://lost-space.test", undefined], ["https://normal.test", "work"]]);
  } finally {
    await act(() => renderer?.unmount());
    if (actState) Object.defineProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT", actState);
    else Reflect.deleteProperty(globalThis, "IS_REACT_ACT_ENVIRONMENT");
  }
});
