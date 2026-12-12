import { mock } from "bun:test";
import assert from "node:assert/strict";
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import type { Snapshot, TabCloseInput, TabOpenExternalInput } from "@generated/types";
import { defaultUiPreferences } from "../../src/domains/settings/lib/uiPreferences";
import "../uniwindTestHarness";

Object.assign(globalThis, {
  IS_REACT_ACT_ENVIRONMENT: true,
  fetch: async () => new Response(null, { status: 404 }),
});
const listeners = new Set<(state: string) => void>();
function activate() {
  for (const listener of listeners) listener("background");
  for (const listener of listeners) listener("active");
}
const duringRead = process.argv[2] === "pending";
const routes = process.argv[5] === "routes";
const littleArc = process.argv[3] === "card";
function returnToApp() {
  activate();
  if (process.argv[4] === "twice") activate();
}
const firstRead = Promise.withResolvers<string>();
const firstAck = Promise.withResolvers<void>();
const pending = [{ id: "cold", url: "https://example.com" }];
const saved: boolean[] = [], acknowledged: string[] = [];
let reads = 0, queueReads = 0;
let snapshot: Snapshot = {
  version: 1, revision: 1, keymapVersion: 3, keyBindings: [],
  activeWorkspaceId: "space", workspaces: [{ id: "space", name: "Home" }, { id: "work", name: "Work", contextKey: "work-context" }],
  activeTabId: "initial",
  tabs: [{ id: "initial", workspaceId: "space", url: "https://example.net", title: "Home" }],
};
let durable: Snapshot;
const runtime = {
  initializeBrowserTools: async () => JSON.stringify({ schema: 1, restoreSessions: true, trackingProtection: "engine-default", textScale: 1, sites: [] }),
  refreshMedia() {}, configureKeys() {}, reconcileTabs(tabs: {id: string; spaceKey: string}[]) {
    if (routes) for (const tab of tabs.filter(t => t.id === "warm" || t.id === "cold"))
      assert.equal(tab.spaceKey, tab.id === "cold" ? "work:work-context" : "space:");
  },
  readSnapshot: async () => JSON.stringify(snapshot),
  saveSnapshot: async (json: string) => { durable = JSON.parse(json); },
  readUiPreferences: async () => {
    if (++reads === 1) return firstRead.promise;
    return JSON.stringify({ ...defaultUiPreferences, externalLinksInLittleArc: littleArc, spaceRoutes: routes ? [{ pattern: "example.com", workspaceId: "work" }, { pattern: "example.org", workspaceId: "space" }] : [] });
  },
  saveUiPreferences: async (json: string) => { saved.push(JSON.parse(json).externalLinksInLittleArc); },
  pendingExternalLinks: async () => { queueReads++; return JSON.stringify(pending); },
  acknowledgeExternalLink: async (id: string) => {
    assert.equal(durable.activeTabId, id);
    assert.equal(pending.shift()?.id, id);
    acknowledged.push(id);
    if (id === "cold") await firstAck.promise;
  },
};
mock.module("@generated/react-native", () => ({
  unikit: { ready: async () => {} },
  snapshotRestore: async ({ json }: { json: string }) => JSON.parse(json),
  tabClose: async ({ tabId, returnToTabId }: TabCloseInput) => {
    assert.equal(tabId, "warm");
    assert.equal(returnToTabId, "cold");
    snapshot = { ...snapshot, activeTabId: returnToTabId, tabs: snapshot.tabs.filter(tab => tab.id !== tabId) };
    return snapshot;
  },
  tabOpenExternal: async ({ requestId, url, workspaceId }: TabOpenExternalInput) => {
    assert.equal(workspaceId, routes ? requestId === "cold" ? "work" : "space" : null);
    const destination = workspaceId ?? snapshot.activeWorkspaceId;
    const tab = { id: requestId, url, workspaceId: destination, title: url };
    snapshot = { ...snapshot, activeWorkspaceId: destination, activeTabId: requestId, tabs: [...snapshot.tabs, tab] };
    return snapshot;
  },
}));
const subscription = () => ({ remove() {} });
class Value {
  constructor(public value: number) {}
  setValue(value: number) { this.value = value; }
  stopAnimation() {}
  interpolate() { return 0; }
}
const animation = (value: Value, options: { toValue: number }) => ({
  start() { value.setValue(options.toValue); }, stop() {},
});
mock.module("react-native", () => ({
  NativeModules: { BrowserRuntime: runtime },
  AppState: { addEventListener(_: string, listener: (state: string) => void) {
    listeners.add(listener);
    return { remove: () => listeners.delete(listener) };
  } },
  DeviceEventEmitter: { addListener: subscription },
  NativeEventEmitter: class { addListener = subscription; },
  Alert: {}, StyleSheet: { flatten: (styles: object[]) => Object.assign({}, ...styles) },
  BackHandler: { addEventListener: subscription },
  Keyboard: { dismiss() {} },
  AccessibilityInfo: { isReduceMotionEnabled: async () => true, addEventListener: subscription },
  Platform: { OS: "android" }, PixelRatio: { get: () => 1 },
  useColorScheme: () => "light", useWindowDimensions: () => ({ width: 360, height: 800 }),
  View: "View", Text: "Text", Pressable: "Pressable", Image: "Image", TextInput: "TextInput",
  ScrollView: "ScrollView", FlatList: "FlatList", Switch: "Switch", Modal: "Modal",
  PanResponder: { create: () => ({ panHandlers: {} }) },
  Easing: { bezier: () => (v: number) => v },
  Animated: {
    View: "View", createAnimatedComponent: (host: string) => host,
    Value, ValueXY: class {}, timing: animation, spring: animation,
    multiply: (a: Value, b: Value) => ({ get value() { return a.value * b.value; } }),
    parallel: (group: ReturnType<typeof animation>[]) => ({
      start(done?: (result: { finished: boolean }) => void) {
        group.forEach(item => item.start());
        done?.({ finished: true });
      }, stop() {},
    }),
  },
}));
mock.module("react-native-safe-area-context", () => ({
  SafeAreaView: "SafeAreaView", SafeAreaProvider: "SafeAreaProvider",
  useSafeAreaInsets: () => ({ top: 0, left: 0, right: 0, bottom: 0 }),
}));
mock.module("react-native-svg", () => ({
  default: "Svg", Path: "Path", Circle: "Circle", Polyline: "Polyline", Defs: "Defs",
  LinearGradient: "LinearGradient", Pattern: "Pattern", Rect: "Rect", Stop: "Stop",
}));
mock.module("@unikit-bridge/ui", () => ({ Button: "Button", Badge: "Badge", Separator: "Separator", Card: "Card", Kbd: "Kbd" }));
mock.module("../../modules/browser-surface/src/BrowserSurfaceNativeComponent", () => ({ default: "Surface", Commands: {} }));
const { default: App } = await import("../../App");
let tree!: ReactTestRenderer;
function checkTab(id: string, url: string, card: boolean) {
  const active = tree.root.findAllByType("Surface" as React.ElementType).filter(node => node.props.active);
  assert.deepEqual(active.map(node => [node.props.tabId, node.props.initialUrl]), [[id, url]]);
  assert.equal(tree.root.findAllByProps({ accessibilityLabel: "Open in space" }).length > 0, card);
}
await act(async () => { tree = create(<App />); });
checkTab("initial", "https://example.net", false);
assert.equal(reads, 1);
assert.equal(queueReads, 0);
assert.deepEqual(saved, []);
pending.push({ id: "warm", url: "https://example.org" });
if (duringRead) await act(returnToApp);
assert.equal(reads, 1);
assert.equal(queueReads, 0);
assert.deepEqual(saved, []);
await act(async () => firstRead.reject(Error("read failed")));
if (!duringRead) {
  assert.equal(reads, 1);
  assert.equal(queueReads, 0);
  assert.deepEqual(saved, []);
  await act(returnToApp);
}
assert.equal(reads, 2);
assert.deepEqual(acknowledged, ["cold"]);
checkTab("cold", "https://example.com", littleArc && !routes);
await act(async () => firstAck.resolve());
assert.deepEqual(acknowledged, ["cold", "warm"]);
checkTab("warm", "https://example.org", littleArc && !routes);
assert.equal(saved[0], littleArc);
assert.ok(saved.every(value => value === littleArc));
await act(async () => activate());
assert.equal(reads, 2);
if (littleArc && !routes) {
  const contentStyle = () => {
    const view = tree.root.findAllByType("View" as React.ElementType).find(node => {
      const style = Object.assign({}, ...[node.props.style].flat(Infinity));
      return style.opacity?.value !== undefined && style.transform?.[0]?.translateY instanceof Value;
    });
    assert.ok(view);
    return Object.assign({}, ...[view.props.style].flat(Infinity));
  };
  const card = contentStyle();
  await act(async () => tree.root.findAllByProps({ accessibilityLabel: "Close Little Arc" })[0].props.onPress());
  await act(async () => activate());
  checkTab("cold", "https://example.com", false);
  const restored = contentStyle();
  assert.equal(restored.opacity, card.opacity);
  assert.equal(restored.opacity.value, 1);
  assert.equal(restored.transform[0].translateY.value, 0);
}
await act(async () => tree.unmount());
