// Runs in its own Bun process so native module mocks cannot affect other tests.
import { mock } from "bun:test";
import assert from "node:assert/strict";
import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const listeners = new Map<string, Set<(event: Record<string, unknown>) => void>>();
const emit = (name: string, message: Record<string, unknown>) =>
  listeners.get(name)?.forEach((listener) => listener(message));
mock.module("react-native", () => ({
  DeviceEventEmitter: {
    addListener(name: string, listener: (event: Record<string, unknown>) => void) {
      const group = listeners.get(name) ?? new Set();
      listeners.set(name, group);
      group.add(listener);
      return { remove: () => group.delete(listener) };
    },
  },
  AppState: { addEventListener: () => ({ remove() {} }) },
}));
const config = { schema: 1, restoreSessions: true, trackingProtection: "engine-default", textScale: 1, sites: [] };
const pause = process.argv[2];
let resume: () => void;
const pending = new Promise<void>((resolve) => { resume = resolve; });
const linkOpens: string[][] = [];
const downloads: Array<{ tabId: string; url: string }> = [];
const created: Array<{ url: string; workspaceId: string; options?: { private?: boolean } }> = [];
mock.module("../../src/shared/platform/lib/platform", () => ({ platform: {
  initializeBrowserTools: async () => JSON.stringify(config),
  pendingExternalLinks: async () => "[]",
  consumeContentContext: async () => {
    if (pause === "consume") await pending;
    return "https://example.com/file.bin";
  },
  downloadUrl: async (tabId: string, url: string) => { downloads.push({ tabId, url }); },
  shareUrl: async () => {},
  copyToClipboard() {},
}}));
mock.module("../../src/app/lib/controllerRuntime", () => ({ controller: {
  snapshot: { activeWorkspaceId: "w1", tabs: [{ id: "t1", workspaceId: "w1", private: false, suspended: false, pinned: !!pause }] },
  subscribe: () => () => {},
  openLink: async (url: string, space: string) => { linkOpens.push([url, space]); return "routed"; },
  createTab: async (url: string, workspaceId: string, options?: { private?: boolean }) => {
    created.push({ url, workspaceId, options });
    if (pause === "create") await pending;
    return "t2";
  },
}}));

const { useBrowserWorkflows } = await import("../../src/app/hooks/useBrowserWorkflows");
const opened: string[] = [];
let api: ReturnType<typeof useBrowserWorkflows> | undefined;
function Harness({ hydrated = true }: { hydrated?: boolean }) {
  api = useBrowserWorkflows({
    onError: (error) => { throw Error("unexpected hook error: " + error); },
    onNotice() {},
    externalLinksReady: hydrated,
    onExternalTab() { throw Error("unexpected external launch"); },
    canPreviewTab: id => id === "t1",
    onContentTab: (snapshot, source, mode) => opened.push(`${snapshot}:${source}:${mode}`),
    onCommand() {},
  });
  return null;
}
let renderer: ReactTestRenderer;
await act(async () => { renderer = create(<Harness hydrated={!pause} />); });
if (pause) {
  await act(async () => emit("BrowserLinkPreview", { requestId: "early", tabId: "t1", trigger: "cross-site" }));
  assert.equal(created.length, pause === "create" ? 1 : 0);
  await act(async () => renderer.update(<Harness />));
  await act(async () => resume());
  assert.deepEqual(opened, ["t2:t1:preview"]);
  process.exit(0);
}
assert.equal(api?.ready, true, "initialization must settle before context actions");

// Content-menu privateOpen: a normal-tab link opens as a private tab.
await act(async () => {
  emit("BrowserContentContextMenu", { requestId: "r1", tabId: "t1", linkUri: "https://example.com/file.bin" });
});
assert.equal(api?.context?.requestId, "r1");
await act(async () => { await api!.selectContext("r1", "link", "privateOpen"); });
assert.deepEqual(created, [
  { url: "https://example.com/file.bin", workspaceId: "w1", options: { private: true } },
]);
assert.deepEqual(opened, ["t2:t1:tab"]);

// Content-menu download: the consumed URL is handed to the native download bridge.
await act(async () => {
  emit("BrowserContentContextMenu", { requestId: "r2", tabId: "t1", imageUri: "https://example.com/file.bin" });
});
await act(async () => { await api!.selectContext("r2", "image", "download"); });
assert.deepEqual(downloads, [{ tabId: "t1", url: "https://example.com/file.bin" }]);
assert.equal(created.length, 1, "download must not open a tab");

for (const mode of ["split", "preview"] as const) {
  await act(async () => { emit("BrowserContentContextMenu", { requestId: mode, tabId: "t1", linkUri: "https://example.com" }); });
  await act(async () => { await api!.selectContext(mode, "link", mode); });
  assert.equal(opened.at(-1), `t2:t1:${mode}`);
}

const beforeGestures = created.length;
for (const [tabId, trigger] of [["t1", "cross-site"], ["missing", "alt"], ["t1", "alt"]]) {
  await act(async () => { emit("BrowserLinkPreview", { requestId: "gesture", tabId, trigger }); });
}
assert.equal(created.length, beforeGestures + 1);
assert.equal(opened.at(-1), "t2:t1:preview");

await act(async () => { emit("BrowserLinkPreview", { requestId: "route", tabId: "t1", trigger: "route" }); });
assert.equal(opened.at(-1), "routed:t1:tab");
await act(async () => { emit("BrowserContentContextMenu", { requestId: "open", tabId: "t1" }); });
await act(async () => { await api!.selectContext("open", "link", "open"); });
assert.deepEqual(linkOpens, Array(2).fill(["https://example.com/file.bin", "w1"]));
assert.equal(opened.at(-1), "routed:t1:tab");

process.stdout.write(JSON.stringify({ contextActionsVerified: true }) + "\n");
