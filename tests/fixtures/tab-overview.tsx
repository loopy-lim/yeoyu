import "../uniwindTestHarness";
import { mock } from "bun:test";
import assert from "node:assert/strict";
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import type { Tab } from "@generated/types";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
mock.module("react-native", () => ({
  View: "View", Pressable: "Pressable", Text: "Text", Image: "Image",
  FlatList: ({ data, renderItem, ListHeaderComponent }: { data: Tab[]; ListHeaderComponent: React.ReactNode; renderItem(props: { item: Tab }): React.ReactNode }) =>
    <>{ListHeaderComponent}{data.map((item) => <React.Fragment key={item.id}>{renderItem({ item })}</React.Fragment>)}</>,
}));
mock.module("react-native-svg", () => ({ default: "Svg", Path: "Path" }));
const reads: string[] = [];
mock.module("../../src/domains/navigation/lib/favicons", () => ({
  favicons: { peekForUrl: (url: string) => { reads.push(url); return null; } },
}));
const { TabOverview } = await import("../../src/domains/tabs/component/TabOverview");
const base = { id: "first", title: "News", url: "https://example.com/a", workspaceId: "1" };
const tabs = [
  base,
  { ...base, id: "second", workspaceId: "2" },
  { ...base, id: "closed", suspended: true, pinned: true },
  { ...base, id: "panel", panel: true },
  { ...base, id: "secret", private: true, title: "Private page" },
];
const actions: string[] = [];
const scene = (privateMode: boolean, view: "grid" | "list" = "grid") => (
  <TabOverview tabs={tabs} view={view} onView={mode => actions.push(mode)} onClose={() => actions.push("dismiss")}
    archived={[{ ...base, id: "archive", title: "Saved" }]} workspaces={[{ id: "1", name: "Home" }, { id: "2", name: "Work" }]}
    activeId="second" privateMode={privateMode} label={(tab) => tab.title}
    onSelect={(id) => actions.push(`select:${id}`)} onCloseTab={(id) => actions.push(`close:${id}`)} />
);
let tree!: ReactTestRenderer;
const buttons = () => tree.root.findAllByType("Pressable" as React.ElementType);
const previous = console.error;
console.error = (...args: unknown[]) => {
  if (!String(args[0]).includes("react-test-renderer is deprecated")) previous(...args);
};
try {
  await act(() => { tree = create(scene(false)); });
  const rows = () => buttons().filter(b => b.props.accessibilityLabel?.match(/^(Tab|Close|Restore) .* · /));
  assert.deepEqual(rows().map((button) => button.props.accessibilityLabel), [
    "Tab News · example.com · Home", "Close News · example.com · Home",
    "Tab News · example.com · Work", "Close News · example.com · Work",
  ]);
  assert.equal(rows()[2]!.props.accessibilityState.selected, true);
  rows()[2]!.props.onPress();
  rows()[1]!.props.onPress();
  assert.deepEqual(actions, ["select:second", "close:first"]);
  assert.equal(reads.length, 2);
  buttons().find(b => b.props.accessibilityLabel === "List")!.props.onPress();
  assert.equal(actions.at(-1), "list");
  await act(() => tree.update(scene(false, "list")));
  assert.equal(buttons().find(b => b.props.accessibilityLabel === "List")!.props.accessibilityState.checked, true);
  assert.equal(rows().length, 4);
  const archiveButton = () => buttons().find(b => b.props.accessibilityLabel === "Archived (1)");
  await act(() => archiveButton()!.props.onPress());
  const heading = () => tree.root.findByProps({ accessibilityRole: "header" }).props.children;
  assert.equal(heading(), "Archived (1)");
  const choices = tree.root.findByProps({ accessibilityRole: "radiogroup" });
  assert.equal(choices.props.accessibilityLabel, "Tab view");
  assert.deepEqual(choices.findAllByProps({ accessibilityRole: "radio" }).map(r => r.props.accessibilityState.checked), [true, false]);
  assert.deepEqual(rows().map(b => b.props.accessibilityLabel), ["Restore Saved · example.com · Home"]);
  rows()[0]!.props.onPress();
  assert.equal(actions.at(-1), "select:archive");
  await act(() => tree.update(scene(true)));
  assert.equal(archiveButton(), undefined);
  assert.notEqual(heading(), "Archived (1)");
  assert.deepEqual(rows().map((button) => button.props.accessibilityLabel), [
    "Tab Private page · example.com · Private", "Close Private page · example.com · Private",
  ]);
  assert.equal(reads.length, 2);
  await act(() => tree.unmount());
} finally {
  console.error = previous;
}
