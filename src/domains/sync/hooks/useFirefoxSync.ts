import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import type { Snapshot } from "@generated/types";
import type { BrowserController } from "@/app/lib/BrowserController";
import { platform } from "@/shared/platform/lib/platform";
import { history } from "@/domains/navigation/lib/history";
import type { OptionalEngine } from "../lib/optionalUploads";
import { decodeBase64Url } from "../lib/base64";
import { diffBookmarks } from "../lib/changeDetector";
import {
  buildAuthorizationFlow,
  FXA_ORIGIN,
  type AuthorizationRequest,
  type HttpTransport,
} from "../lib/fxa";
import type { LocalBookmarkSnapshot, SyncErrorKind } from "../lib/model";
import { platformRandomSource, type LocalApplyOp } from "../lib/outbound";
import type { SpacesApplyHost } from "../lib/spacesApply";
import { SyncStore, classifySyncFailure, type SyncStoreState } from "../lib/syncStore";

export function useFirefoxSync({
  controller,
  state,
  run,
  onLoginTabOpened,
  onLoginError,
}: {
  controller: BrowserController;
  state: Snapshot | null;
  run: (promise: Promise<unknown>) => void;
  onLoginTabOpened: (tabId: string | null) => void;
  onLoginError: (kind: SyncErrorKind) => void;
}) {
  const syncStoreRef = useRef<SyncStore | null>(null);
  if (!syncStoreRef.current)
    syncStoreRef.current = new SyncStore(undefined, undefined, {
      // Hermes drains the microtask queue before native events: a macrotask
      // hop is what actually returns control to touch/scroll between
      // decryption batches (F-G1-2).
      historySource: () => history.entries,
      yieldControl: () => new Promise((resolve) => setTimeout(resolve, 0)),
      ...(platform.secureRandomB64
        ? { randomSource: platformRandomSource(platform.secureRandomB64) }
        : {}),
    });
  const syncStore = syncStoreRef.current;
  const [syncState, setSyncState] = useState<SyncStoreState>(() =>
    syncStore.getState()
  );
  const consentEpoch = syncStore.getConsentEpoch();
  const [syncLogin, setSyncLogin] = useState<{
    request: AuthorizationRequest;
    tabId: string | null;
  } | null>(null);
  const syncLoginRef = useRef(syncLogin);
  syncLoginRef.current = syncLogin;
  // No native bridge (tests, hosts without the sync methods): the store keeps
  // its unreachable transport and nothing can ever hit the network (AC-6).
  const syncPlatformAvailable = !!(
    platform.httpRequest &&
    platform.readSyncSecrets &&
    platform.saveSyncSecrets &&
    platform.clearSyncSecrets &&
    platform.readSyncTree &&
    platform.saveSyncTree &&
    platform.clearSyncTree &&
    platform.loadOutbound &&
    platform.saveOutbound &&
    platform.clearOutbound &&
    platform.secureRandomB64 &&
    platform.setSyncLoginCapture
  );
  const syncBookmarkPrevRef = useRef<LocalBookmarkSnapshot | null>(null);
  const syncDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncEchoSkipRef = useRef(new Set<string>());
  const syncRetryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const syncRetryStepRef = useRef(0);
  useEffect(() => {
    if (!syncPlatformAvailable) return;
    const syncHttp: HttpTransport = {
      // GeckoWebExecutor fetch: no cookies, no cache, GET/POST http(s) only.
      request: async (input) => {
        const response = JSON.parse(
          await platform.httpRequest!(JSON.stringify(input))
        ) as { status: number; headers?: Record<string, string>; body: string };
        return {
          status: response.status,
          headers: response.headers ?? {},
          body: response.body,
        };
      },
    };
    // syncStore.load() runs the storage channels through
    // Promise.resolve().then(fn), which invokes fn with the promise's
    // fulfillment value (undefined) as an argument. A raw NativeModules
    // reference would then be called with one extra argument; RN's native
    // arity validation rejects it and the channel's .catch(() => null)
    // swallows the rejection into a silent null (credentials never load —
    // the cold-start bug). Arrow wrappers ignore the injected argument.
    const native = platform;
    syncStore.attach(
      {
        readSecrets: () => native.readSyncSecrets!(),
        saveSecrets: (json: string) => native.saveSyncSecrets!(json),
        clearSecrets: () => native.clearSyncSecrets!(),
        readTree: () => native.readSyncTree!(),
        saveTree: (json: string) => native.saveSyncTree!(json),
        clearTree: () => native.clearSyncTree!(),
        readOutbound: () => native.loadOutbound!(),
        saveOutbound: (json: string) => native.saveOutbound!(json),
        clearOutbound: () => native.clearOutbound!(),
      },
      syncHttp
    );
    const unsubscribe = syncStore.subscribe(() =>
      setSyncState(syncStore.getState())
    );
    void syncStore.load();
    return unsubscribe;
  }, [syncStore, syncPlatformAvailable]);
  useEffect(() => {
    if (!syncPlatformAvailable) return;

    const toLocalBookmarkSnapshot = (
      snapshot: NonNullable<ReturnType<typeof controller.getSnapshot>>
    ): LocalBookmarkSnapshot => ({
      bookmarks: (snapshot.bookmarks ?? []).map((bookmark) => ({
        id: bookmark.id,
        title: bookmark.title,
        url: bookmark.url,
        folderId: bookmark.folderId ?? "",
      })),
      bookmarkFolders: (snapshot.bookmarkFolders ?? []).map((folder) => ({
        id: folder.id,
        title: folder.title,
        parentFolderId: folder.parentFolderId ?? "",
      })),
    });

    const consumeSkipped = (ids: string[]): string[] => {
      const skip = syncEchoSkipRef.current;
      return ids.filter((id) => {
        if (skip.has(id)) {
          skip.delete(id);
          return false;
        }
        return true;
      });
    };

    const scheduleSyncFromLocalChange = () => {
      if (syncDebounceRef.current) clearTimeout(syncDebounceRef.current);
      syncDebounceRef.current = setTimeout(() => {
        syncDebounceRef.current = null;
        if (syncStore.getState().connection === "connected")
          void syncStore.runSync();
      }, 8_000);
    };

    const adapter = {
      getLocalSnapshot(): LocalBookmarkSnapshot {
        const snap = controller.getSnapshot();
        if (!snap) throw new Error("Local bookmark snapshot is not ready");
        return toLocalBookmarkSnapshot(snap);
      },
      async applyIncoming(ops: LocalApplyOp[]): Promise<void> {
        const skip = syncEchoSkipRef.current;
        const mutate = async (id: string, action: () => Promise<unknown>) => {
          skip.add(id);
          try { await action(); } finally { skip.delete(id); }
        };
        for (const op of ops) {
          if (op.kind === "deleteBookmark") {
            await mutate(op.localId, () => controller.bookmarkRemove(op.localId));
            continue;
          }
          if (op.kind === "deleteFolder") {
            await mutate(op.localId, () => controller.bookmarkFolderRemove(op.localId));
            continue;
          }
          if (op.kind === "upsertFolder") {
            if (op.localId) {
              const id = op.localId;
              const existing = adapter
                .getLocalSnapshot()
                .bookmarkFolders.find((folder) => folder.id === op.localId);
              if (!existing) throw new Error("Mapped Firefox folder is missing");
              if ((existing.parentFolderId ?? "") !== op.parentFolderId)
                await mutate(id, () => controller.bookmarkFolderSetParent(id, op.parentFolderId));
              if (existing.title !== op.title)
                await mutate(id, () => controller.bookmarkFolderRename(id, op.title));
            } else {
              const before = adapter.getLocalSnapshot();
              const afterSnap = await controller.bookmarkFolderCreate(op.title, op.parentFolderId);
              const created = diffBookmarks(
                before,
                toLocalBookmarkSnapshot(afterSnap)
              ).foldersCreated;
              if (created.length !== 1) throw new Error("Cannot identify received Firefox folder");
              if (op.guid) syncStore.assignRemoteGuid(created[0]!, op.guid);
            }
            continue;
          }
          if (op.kind === "upsertBookmark") {
            if (op.localId) {
              const id = op.localId;
              const existing = adapter
                .getLocalSnapshot()
                .bookmarks.find((bookmark) => bookmark.id === op.localId);
              if (!existing) throw new Error("Mapped Firefox bookmark is missing");
              if (
                existing.title !== op.title ||
                existing.url !== op.url
              )
                await mutate(id, () => controller.bookmarkUpdate(id, op.title, op.url));
              const folderId = existing.folderId ?? "";
              if (folderId !== op.folderId)
                await mutate(id, () => controller.bookmarkSetFolder(id, op.folderId));
            } else {
              const before = adapter.getLocalSnapshot();
              const afterSnap = await controller.bookmarkCreate(
                op.title,
                op.url,
                op.folderId
              );
              const created = diffBookmarks(
                before,
                toLocalBookmarkSnapshot(afterSnap)
              ).created;
              if (created.length !== 1) throw new Error("Cannot identify received Firefox bookmark");
              if (op.guid) syncStore.assignRemoteGuid(created[0]!, op.guid);
            }
            continue;
          }
          if (op.kind === "setBookmarkFolder") {
            const existing = adapter
              .getLocalSnapshot()
              .bookmarks.find((bookmark) => bookmark.id === op.localId);
            if (!existing) continue;
            if ((existing.folderId ?? "") !== op.folderId)
              await mutate(op.localId, () => controller.bookmarkSetFolder(op.localId, op.folderId));
            continue;
          }
          if (op.kind === "reorderInFolder") {
            const folderId = op.folderId;
            for (let target = 0; target < op.orderedLocalIds.length; target += 1) {
              const id = op.orderedLocalIds[target]!;
              const snap = adapter.getLocalSnapshot();
              const siblings = snap.bookmarks.filter(
                (bookmark) => (bookmark.folderId ?? "") === folderId
              );
              const current = siblings.findIndex((bookmark) => bookmark.id === id);
              const slot = siblings[target];
              if (current < 0 || current === target || !slot) continue;
              await mutate(id, () => controller.bookmarkMove(id, snap.bookmarks.indexOf(slot)));
            }
          }
        }
      },
    };

    syncStore.setLocalAdapter(adapter);
    // Publish our open tabs (non-private) so Zen/Firefox list this device in
    // their synced-tabs panels; recency from the active tab + updatedAt.
    // Sidebar panels are background utilities, not tabs we advertise.
    syncStore.setTabsSource(() => {
      const snap = controller.getSnapshot();
      if (!snap) return null;
      return snap.tabs
        .filter((tab) => !tab.private && !tab.panel)
        .map((tab) => ({
          title: tab.customTitle || tab.title || tab.url,
          url: tab.url,
          lastUsedMs:
            tab.id === snap.activeTabId
              ? Date.now()
              : tab.updatedAt !== undefined
                ? Number(tab.updatedAt)
                : null,
        }));
    });
    const spacesHost: SpacesApplyHost = {
      getSnapshot: () => controller.getSnapshot(),
      createWorkspace: (name) => controller.workspace(name),
      renameWorkspace: (workspaceId, name) =>
        controller.renameWorkspace(workspaceId, name),
      removeWorkspace: (workspaceId) => controller.removeWorkspace(workspaceId),
      moveWorkspace: (workspaceId, index) =>
        controller.moveWorkspace(workspaceId, index),
      activateWorkspace: (workspaceId) =>
        controller.activateWorkspace(workspaceId),
      createTab: (url, workspaceId) => controller.createTab(url, workspaceId),
      closeTab: (tabId) => controller.close(tabId),
      renameTab: (tabId, title) => controller.rename(tabId, title),
      setFavorite: (tabId, favorite) =>
        controller.setFavorite(tabId, favorite),
      setPinned: (tabId, pinned) => controller.setPinned(tabId, pinned),
      bookmarkFolderCreate: (title, parentFolderId) =>
        controller.bookmarkFolderCreate(title, parentFolderId ?? ""),
      bookmarkFolderRename: (folderId, title) =>
        controller.bookmarkFolderRename(folderId, title),
      bookmarkFolderSetParent: (folderId, parentFolderId) =>
        controller.bookmarkFolderSetParent(folderId, parentFolderId),
      bookmarkFolderRemove: (folderId) =>
        controller.bookmarkFolderRemove(folderId),
      bookmarkCreate: (title, url, folderId) =>
        controller.bookmarkCreate(title, url, folderId),
      bookmarkUpdate: (bookmarkId, title, url) =>
        controller.bookmarkUpdate(bookmarkId, title, url),
      bookmarkRemove: (bookmarkId) => controller.bookmarkRemove(bookmarkId),
      skipLocalId: (localId) => {
        syncEchoSkipRef.current.add(localId);
      },
    };
    syncStore.setSpacesHost(spacesHost);
    const initial = controller.getSnapshot();
    syncBookmarkPrevRef.current = initial
      ? toLocalBookmarkSnapshot(initial)
      : null;

    const onBookmarksChanged = () => {
      const snap = controller.getSnapshot();
      if (!snap) return;
      const next = toLocalBookmarkSnapshot(snap);
      // Wait for the initial snapshot from controller.initialize() before
      // diffing; otherwise every restored bookmark looks newly created at
      // Date.now() and marks outbound dirty on every cold launch.
      if (syncBookmarkPrevRef.current === null) {
        syncBookmarkPrevRef.current = next;
        return;
      }
      const prev = syncBookmarkPrevRef.current;
      syncBookmarkPrevRef.current = next;
      const diff = diffBookmarks(prev, next);
      const changedAtMs = Date.now();
      let dirty = false;
      for (const id of consumeSkipped([
        ...diff.created,
        ...diff.updated,
        ...diff.foldersCreated,
        ...diff.foldersRenamed,
      ])) {
        syncStore.noteLocalChange(id, changedAtMs);
        dirty = true;
      }
      for (const id of consumeSkipped([
        ...diff.deleted,
        ...diff.foldersDeleted,
      ])) {
        syncStore.noteLocalDelete(id, changedAtMs);
        dirty = true;
      }
      if (dirty && syncStore.getState().connection === "connected")
        scheduleSyncFromLocalChange();
    };

    const unsubscribeController = controller.subscribe(onBookmarksChanged);
    return () => {
      unsubscribeController();
      syncStore.setLocalAdapter(null);
      syncStore.setTabsSource(null);
      syncStore.setSpacesHost(null);
      if (syncDebounceRef.current) {
        clearTimeout(syncDebounceRef.current);
        syncDebounceRef.current = null;
      }
    };
  }, [syncStore, syncPlatformAvailable]);
  const syncStartupDoneRef = useRef(false);
  useEffect(() => {
    if (!syncPlatformAvailable || syncStartupDoneRef.current) return;
    if (!state || syncState.connection !== "connected") return;
    syncStartupDoneRef.current = true;
    console.info("sync startup: auto runSync");
    void syncStore.runSync();
  }, [syncPlatformAvailable, state, syncState.connection, syncStore]);
  useEffect(() => {
    if (!syncLogin?.tabId || !state) return;
    const tabs = controller.getSnapshot()?.tabs ?? state.tabs;
    if (!tabs.some((tab) => tab.id === syncLogin.tabId)) {
      syncLoginRef.current = null;
      setSyncLogin(null);
      platform.setSyncLoginCapture?.(false, null);
    }
  }, [state, syncLogin]);
  useEffect(() => {
    if (!syncPlatformAvailable) return;
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active" && syncStore.getState().connection === "connected")
        void syncStore.runSync();
    });
    return () => subscription.remove();
  }, [syncStore, syncPlatformAvailable]);
  useEffect(() => {
    if (!syncPlatformAvailable || syncState.connection !== "connected") return;
    // Foreground keep-warm: without this, bookmarks/tabs changed on other
    // devices only arrive at cold start or a manual sync while yeoyu stays
    // open (idle syncs are a single cheap info/collections GET).
    const timer = setInterval(() => {
      if (
        AppState.currentState === "active" &&
        syncStore.getState().connection === "connected"
      )
        void syncStore.runSync();
    }, 5 * 60_000);
    return () => clearInterval(timer);
  }, [syncStore, syncPlatformAvailable, syncState.connection]);
  useEffect(() => {
    if (!syncPlatformAvailable) return;
    const { connection, lastResult, pendingUploads, syncing } = syncState;
    if (connection !== "connected" || pendingUploads === 0) {
      syncRetryStepRef.current = 0;
      return;
    }
    if (!lastResult || lastResult.kind === "ok") {
      syncRetryStepRef.current = 0;
      return;
    }
    // Network failures always retry; server failures (412/503) with a non-empty
    // outbox also retry so a lost race or overloaded POST does not stall until
    // the next manual/AppState sync.
    const retryable =
      lastResult.kind === "network" || lastResult.kind === "server";
    if (!retryable || syncing) return;
    const delays = [30_000, 60_000, 300_000] as const;
    const step = Math.min(syncRetryStepRef.current, delays.length - 1);
    const headerMs =
      lastResult.retryAfterSeconds != null
        ? Math.max(0, lastResult.retryAfterSeconds * 1000)
        : 0;
    const delay = Math.max(delays[step]!, headerMs);
    syncRetryStepRef.current = step + 1;
    if (syncRetryTimerRef.current) clearTimeout(syncRetryTimerRef.current);
    syncRetryTimerRef.current = setTimeout(() => {
      syncRetryTimerRef.current = null;
      if (syncStore.getState().connection === "connected")
        void syncStore.runSync();
    }, delay);
    return () => {
      if (syncRetryTimerRef.current) {
        clearTimeout(syncRetryTimerRef.current);
        syncRetryTimerRef.current = null;
      }
    };
  }, [syncPlatformAvailable, syncState, syncStore]);
  // While the login tab is open the store is still "disconnected"; the panel
  // shows the connect-in-progress state for that whole phase.
  const syncPanelState: SyncStoreState = syncLogin
    ? { ...syncState, connection: "connecting" }
    : syncState;
  const closeSyncLoginTab = (tabId: string | null) => {
    if (!tabId) {
      console.info("sync login close skipped: no tabId");
      return;
    }
    // The user may have closed the login tab themselves; closing again
    // would surface a controller error for a tab that is already gone.
    if (controller.getSnapshot()?.tabs.some((tab) => tab.id === tabId))
      run(controller.close(tabId));
    else console.info("sync login tab already absent at close time");
  };
  const startSyncConnect = () => {
    if (!syncPlatformAvailable || syncLoginRef.current) return;
    const secureRandomB64 = platform.secureRandomB64;
    if (!secureRandomB64) return;
    secureRandomB64(128)
      .then((poolB64) => {
        // One fresh pool per login attempt; the flow draws verifier (32) +
        // state (16) + ephemeral key (32) = 80 bytes, so 128 leaves slack.
        const pool = decodeBase64Url(poolB64);
        let cursor = 0;
        const { url, request } = buildAuthorizationFlow((count) => {
          if (cursor + count > pool.length)
            throw new Error("sync random pool exhausted");
          const slice = pool.subarray(cursor, cursor + count);
          cursor += count;
          return slice;
        });
        // A previous login attempt can leave an FxA tab behind (the app died
        // mid-login and session restore brought the tab back). Two live
        // accounts.firefox.com pages share origin storage and corrupt each
        // other's OAuth flow state — the fresh page advances to the password
        // step, then resets to the email step (observed on device and
        // emulator). Close stragglers before opening the login tab.
        const staleFxaTabs = (controller.getSnapshot()?.tabs ?? []).filter(
          (tab) => tab.id && tab.url.startsWith(`${FXA_ORIGIN}/`)
        );
        run(
          Promise.all(
            staleFxaTabs.map((tab) =>
              controller.close(tab.id!).catch(() => undefined)
            )
          )
            .then(() => controller.createTab(url))
            .then((snapshot) => {
              const tabId = snapshot.activeTabId ?? null;
              platform.setSyncLoginCapture?.(true, tabId);
              setSyncLogin({ request, tabId });
              onLoginTabOpened(tabId);
            })
        );
      })
      .catch((failure) =>
        onLoginError(classifySyncFailure(failure))
      );
  };
  const cancelSyncConnect = () => {
    const login = syncLoginRef.current;
    if (!login) return;
    syncLoginRef.current = null;
    setSyncLogin(null);
    platform.setSyncLoginCapture?.(false, null);
    closeSyncLoginTab(login.tabId);
  };
  const completeSyncLogin = async (code: string) => {
    const login = syncLoginRef.current;
    console.info(`sync login completing tab=${login?.tabId ?? "none"}`);
    if (!login) return;
    syncLoginRef.current = null;
    setSyncLogin(null);
    platform.setSyncLoginCapture?.(false, null);
    closeSyncLoginTab(login.tabId);
    try {
      await syncStore.connect(login.request, code);
    } catch (failure) {
      // The exchange itself failed: back to disconnected, surface why.
      // Message carries status/errno only — never tokens or codes.
      console.warn(
        `sync connect failed: ${failure instanceof Error ? failure.message : String(failure)}`
      );
      onLoginError(classifySyncFailure(failure));
      return;
    }
    // First sync right away; sync errors land in lastResult, not a notice.
    await syncStore.runSync();
  };
  const handleSyncLoginCode = ({ code, state }: { code: string; state: string }) => {
    const login = syncLoginRef.current;
    if (login && state === login.request.state) void completeSyncLogin(code);
  };

  return {
    syncState,
    syncPanelState,
    syncPlatformAvailable,
    startSyncConnect,
    cancelSyncConnect,
    handleSyncLoginCode,
    syncNow: (engine?: OptionalEngine) => {
      const current = syncStore.getState();
      if (engine && (consentEpoch !== syncStore.getConsentEpoch() || current.syncing || current.connection !== "connected")) return;
      void syncStore.runSync(engine);
    },
    disconnectSync: () => {
      void syncStore.disconnect();
    },
  };
}
