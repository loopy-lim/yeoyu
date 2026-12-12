import { mock } from "bun:test";
import assert from "node:assert/strict";
import React, { useEffect, useReducer, useState } from "react";
import { act, create } from "react-test-renderer";
import { defaultUiPreferences, loadUiPreferences, reduceUiPreferences } from "../../src/domains/settings/lib/uiPreferences";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const listeners = new Set<(state: string) => void>();
const AppState = { addEventListener(_: string, listener: (state: string) => void) {
  listeners.add(listener);
  return { remove: () => listeners.delete(listener) };
} };
const activate = () => listeners.forEach(listener => listener("active"));
mock.module("react-native", () => ({ AppState, DeviceEventEmitter: { addListener: () => ({ remove() {} }) } }));
const pending = [{ id: "cold", url: "https://example.com" }];
const saved: boolean[] = [], shown: string[] = [], acknowledged: string[] = [];
let reads = 0, queueReads = 0;
const platform = {
  initializeBrowserTools: async () => JSON.stringify({ schema: 1, restoreSessions: true, trackingProtection: "engine-default", textScale: 1, sites: [] }),
  readUiPreferences: async () => {
    if (++reads === 1) throw Error("read failed");
    return JSON.stringify({ ...defaultUiPreferences, externalLinksInLittleArc: false });
  },
  saveUiPreferences: async (json: string) => { saved.push(JSON.parse(json).externalLinksInLittleArc); },
  pendingExternalLinks: async () => { queueReads++; return JSON.stringify(pending); },
  acknowledgeExternalLink: async (id: string) => {
    assert.equal(pending.shift()?.id, id);
    acknowledged.push(id);
  },
};
mock.module("../../src/shared/platform/lib/platform", () => ({ platform }));
mock.module("../../src/app/lib/controllerRuntime", () => ({ controller: {
  snapshot: { tabs: [] }, subscribe: () => () => {}, flush: async () => {},
  openExternal: async (id: string) => ({ activeTabId: id }),
} }));
const { useBrowserWorkflows } = await import("../../src/app/hooks/useBrowserWorkflows");
const { useUiPreferencePersistence } = await import("../../src/domains/settings/hooks/useUiPreferencePersistence");
const app = await Bun.file(new URL("../../src/App.tsx", import.meta.url)).text();
const read = app.indexOf("void loadUiPreferences(");
const start = app.lastIndexOf("  useEffect(() => {", read);
const end = app.indexOf("  }, []);", read);
assert(start >= 0 && read > start && end > read);
const effect = app.slice(start, end + "  }, []);".length);
const useRestore = new Function(
  "useEffect", "AppState", "platform", "loadUiPreferences", "updateUi", "setUiHydrated", "setError", "setReadFailed",
  new Bun.Transpiler({ loader: "tsx" }).transformSync(effect)
).bind(null, useEffect, AppState, platform, loadUiPreferences);
let ready = false;
function Harness() {
  const [ui, updateUi] = useReducer(reduceUiPreferences, defaultUiPreferences);
  const [hydrated, setHydrated] = useState(false);
  const [, setError] = useState("");
  const [, setReadFailed] = useState(false);
  useRestore(updateUi, setHydrated, setError, setReadFailed);
  useUiPreferencePersistence(ui, hydrated, setError, "save failed");
  ready = useBrowserWorkflows({
    externalLinksReady: hydrated, onError: setError, onNotice() {}, onCommand() {}, onContentTab() {},
    onExternalTab: snapshot => shown.push(`${snapshot.activeTabId}:${ui.externalLinksInLittleArc}`),
  }).ready;
  return null;
}
await act(async () => { create(<Harness />); });
assert.equal(ready, true);
assert.equal(reads, 1);
assert.equal(queueReads, 0);
assert.deepEqual(saved, []);
pending.push({ id: "warm", url: "https://example.org" });
await act(async () => { activate(); activate(); });
assert.equal(reads, 2);
assert.deepEqual(saved, [false]);
assert.deepEqual(shown, ["cold:false", "warm:false"]);
assert.deepEqual(acknowledged, ["cold", "warm"]);
await act(async () => activate());
assert.equal(reads, 2);
