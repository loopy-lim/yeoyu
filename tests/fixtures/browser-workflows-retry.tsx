import { mock } from "bun:test";
import assert from "node:assert/strict";
import React, { useState } from "react";
import { act, create } from "react-test-renderer";
import { defaultUiPreferences } from "../../src/domains/settings/lib/uiPreferences";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const listeners = new Set<(state: string) => void>();
const AppState = { addEventListener(_: string, listener: (state: string) => void) {
  listeners.add(listener);
  return { remove: () => listeners.delete(listener) };
} };
const activate = () => {
  for (const listener of listeners) listener("background");
  for (const listener of listeners) listener("active");
};
const duringRead = process.argv[2] === "pending";
const firstRead = Promise.withResolvers<string>();
const littleArc = duringRead;
mock.module("react-native", () => ({ AppState, DeviceEventEmitter: { addListener: () => ({ remove() {} }) } }));
const pending = [{ id: "cold", url: "https://example.com" }];
const saved: boolean[] = [], shown: string[] = [], acknowledged: string[] = [];
let reads = 0, queueReads = 0;
const platform = {
  initializeBrowserTools: async () => JSON.stringify({ schema: 1, restoreSessions: true, trackingProtection: "engine-default", textScale: 1, sites: [] }),
  readUiPreferences: async () => {
    if (++reads === 1) return firstRead.promise;
    return JSON.stringify({ ...defaultUiPreferences, externalLinksInLittleArc: littleArc });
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
const { useBrowserPreferences } = await import("../../src/app/hooks/useBrowserPreferences");
let ready = false;
function Harness() {
  const [, setError] = useState("");
  const { ui, uiHydrated, externalLinks } = useBrowserPreferences((id, overlay) => {
    shown.push(`${id}:${overlay}`);
  });
  useUiPreferencePersistence(ui, uiHydrated, setError, "save failed");
  ready = useBrowserWorkflows({
    ...externalLinks, onError: setError, onNotice() {}, onCommand() {}, onContentTab() {},
  }).ready;
  return null;
}
await act(async () => { create(<Harness />); });
assert.equal(ready, true);
assert.equal(reads, 1);
assert.equal(queueReads, 0);
assert.deepEqual(saved, []);
pending.push({ id: "warm", url: "https://example.org" });
if (duringRead) await act(async () => { activate(); activate(); });
assert.equal(reads, 1);
assert.equal(queueReads, 0);
assert.deepEqual(saved, []);
await act(async () => firstRead.reject(Error("read failed")));
if (!duringRead) {
  assert.equal(reads, 1);
  assert.equal(queueReads, 0);
  assert.deepEqual(saved, []);
  await act(async () => { activate(); activate(); });
}
assert.equal(reads, 2);
assert.equal(saved[0], littleArc);
assert.ok(saved.every(value => value === littleArc));
assert.deepEqual(shown, littleArc ? ["cold:cold", "warm:warm"] : ["cold:null", "warm:null"]);
assert.deepEqual(acknowledged, ["cold", "warm"]);
await act(async () => activate());
assert.equal(reads, 2);
