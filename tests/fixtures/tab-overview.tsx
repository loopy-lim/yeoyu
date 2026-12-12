import "../uniwindTestHarness";
import { mock } from "bun:test";
import assert from "node:assert/strict";
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import type { Tab } from "@generated/types";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
mock.module("react-native", () => ({
  View: "View", Pressable: "Pressable", Text: "Text", Image: "Image",
  FlatList: ({ data, renderItem }: { data: Tab[]; renderItem(props: { item: Tab }): React.ReactNode }) =>
    data.map((item) => <React.Fragment key={item.id}>{renderItem({ item })}</React.Fragment>),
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
const scene = (privateMode: boolean) => (
  <TabOverview tabs={tabs} workspaces={[{ id: "1", name: "Home" }, { id: "2", name: "Work" }]}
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
  assert.deepEqual(buttons().map((button) => button.props.accessibilityLabel), [
    "Tab News · example.com · Home", "Close News · example.com · Home",
    "Tab News · example.com · Work", "Close News · example.com · Work",
  ]);
  assert.equal(buttons()[2]!.props.accessibilityState.selected, true);
  buttons()[2]!.props.onPress();
  buttons()[1]!.props.onPress();
  assert.deepEqual(actions, ["select:second", "close:first"]);
  assert.equal(reads.length, 2);
  await act(() => tree.update(scene(true)));
  assert.deepEqual(buttons().map((button) => button.props.accessibilityLabel), [
    "Tab Private page · example.com · Private", "Close Private page · example.com · Private",
  ]);
  assert.equal(reads.length, 2);
  await act(() => tree.unmount());
} finally {
  console.error = previous;
}
