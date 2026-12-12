import { mock } from "bun:test";
import assert from "node:assert/strict";
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { resolveTestClassNames } from "../uniwindTestHarness";
import type { SpaceRoute } from "../../src/domains/workspaces/lib/spaceRoutes";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
mock.module("react-native", () => ({
  View: "View", Text: "Text", TextInput: "TextInput", Pressable: "Pressable",
}));
const { SpaceRouteSettings } = await import("../../src/domains/settings/component/SpaceRouteSettings");
const spaces = [{ id: "home", name: "Home" }, { id: "work", name: "Work" }];
let tree!: ReactTestRenderer;
let saved: SpaceRoute[] = [];
await act(() => {
  tree = create(<SpaceRouteSettings rules={[]} spaces={spaces} activeId="home" disabled={false}
    onChange={rules => { saved = rules; }} />);
});
const chips = () => tree.root.findAllByProps({ accessibilityRole: "radio" });
const styles = () => chips().map(chip => resolveTestClassNames(chip.props.className));
const [selected, idle] = styles();
assert.notEqual(selected.backgroundColor, idle.backgroundColor);
assert.notEqual(selected.borderColor, idle.borderColor);
assert.deepEqual(chips().map(chip => chip.props.accessibilityState.checked), [true, false]);
await act(() => chips()[1].props.onPress());
assert.deepEqual(styles(), [idle, selected]);
assert.deepEqual(chips().map(chip => chip.props.accessibilityState.checked), [false, true]);
await act(() => tree.root.findByProps({ accessibilityLabel: "Host pattern" }).props.onChangeText("example.com"));
await act(() => tree.root.findByProps({ accessibilityLabel: "Save" }).props.onPress());
assert.deepEqual(saved, [{ pattern: "example.com", workspaceId: "work" }]);
assert.deepEqual(styles(), [selected, idle]);
await act(() => tree.unmount());
