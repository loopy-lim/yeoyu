// Runs in its own Bun process so native module mocks cannot affect other tests.
import { mock } from "bun:test";
import assert from "node:assert/strict";
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const ipad = process.argv[2] === "ipad";
const listeners = new Map<string, Set<(event: { message: string }) => void>>();
const emit = (name: string, message: string) => listeners.get(name)?.forEach((listener) => listener({ message }));
mock.module("react-native", () => ({
  Platform: { OS: ipad ? "ios" : "android" },
  DeviceEventEmitter: { addListener(name: string, listener: (event: { message: string }) => void) {
    const group = listeners.get(name) ?? new Set();
    listeners.set(name, group); group.add(listener);
    return { remove: () => group.delete(listener) };
  } },
  AppState: { addEventListener: () => ({ remove() {} }) },
}));
const config = { schema: 1, restoreSessions: true, trackingProtection: "engine-default", textScale: 1, sites: [] };
mock.module("../../src/shared/platform/lib/platform", () => ({ platform: ipad ? {} : {
  initializeBrowserTools: async () => {
    emit("BrowserSessionStorageError", "A saved tab was invalid; its URL was opened instead");
    return JSON.stringify(config);
  },
  pendingExternalLinks: async () => "[]",
} }));
mock.module("../../src/app/lib/controllerRuntime", () => ({ controller: {
  snapshot: { tabs: [] }, subscribe: () => () => {}, initialize: async () => { attempts++; if (ipad && attempts === 1) throw Error("storage unavailable"); },
} }));

const { useBrowserWorkflows } = await import("../../src/app/hooks/useBrowserWorkflows");
const errors: string[] = [], readiness: boolean[] = [];
let attempts = 0, retry = () => {}, failed = false;
function Harness() {
  const state = useBrowserWorkflows({ onError: (error) => errors.push(error), onNotice() {}, onExternalTab() {}, onContentTab() {}, onCommand() {} });
  readiness.push(state.ready);
  failed = !!state.startupError;
  retry = state.retryStartup;
  return null;
}
let renderer: ReactTestRenderer | undefined;
await act(async () => { renderer = create(<Harness />); });
assert.equal(readiness[0], false, "first Surface must wait for initialization");
if (ipad) {
  assert.equal(failed, true);
  assert.equal(readiness.at(-1), false);
  await act(async () => retry());
  assert.equal(attempts, 2);
}
assert.equal(readiness.at(-1), true, "successful initialization must open the ready gate");
assert.deepEqual(errors, ipad ? [] : ["A saved tab was invalid; its URL was opened instead"], "initialization warning must reach the UI before ready");
await act(async () => renderer?.unmount());
emit("BrowserSessionStorageError", "late warning after unmount");
assert.equal(errors.length, ipad ? 0 : 1, "unmounted hook must release its warning listener");
process.stdout.write(JSON.stringify({ startupWarningDelivered: true, readyGate: true, listenerReleased: true }) + "\n");
