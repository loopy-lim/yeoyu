import { cleanup, computed, effect, lifecycle, platform, signal, type Accessor } from "nsh";
import type { BrowserController } from "@/app/lib/BrowserController";
import { history } from "@/domains/navigation/lib/history";
import { desktopRequest } from "@/domains/sync/lib/desktopTransport";
import { isDesktop } from "@/shared/platform/lib/desktopPages";
import { openFirefoxLogin } from "../components/FirefoxLogin";
import { decodeBase64Url } from "@/domains/sync/lib/base64";
import {
  buildAuthorizationFlow,
  FXA_ORIGIN,
  type AuthorizationRequest,
  type HttpTransport,
} from "@/domains/sync/lib/fxa";
import {
  createLocalBookmarkAdapter,
  localBookmarkSnapshot,
} from "@/domains/sync/lib/localBookmarkAdapter";
import type { LocalBookmarkSnapshot, SyncErrorKind } from "@/domains/sync/lib/model";
import type { OptionalEngine } from "@/domains/sync/lib/optionalUploads";
import { platformRandomSource } from "@/domains/sync/lib/outbound";
import type { SpacesApplyHost } from "@/domains/sync/lib/spacesApply";
import {
  classifySyncFailure,
  SyncStore,
  type SyncStoreState,
} from "@/domains/sync/lib/syncStore";
import type { Snapshot } from "@/shared/core/types";
import { onHostEvent } from "@/shared/platform/lib/nshHost";
import { nshPlatform } from "@/shared/platform/lib/nshPlatform";

export function createFirefoxSync(options: {
  controller: BrowserController;
  snapshot: Accessor<Snapshot | null>;
  run: (promise: Promise<unknown>) => void;
  onLoginTabOpened: (tabId: string | null) => void;
  onLoginError: (kind: SyncErrorKind) => void;
}) {
  const syncStore = new SyncStore(undefined, undefined, {
    historySource: () => history.entries,
    yieldControl: () => new Promise((resolve) => setTimeout(resolve, 0)),
    ...(nshPlatform.secureRandomB64
      ? { randomSource: platformRandomSource(nshPlatform.secureRandomB64) }
      : {}),
  });

  const syncState = signal<SyncStoreState>(syncStore.getState());
  const syncLogin = signal<{
    request: AuthorizationRequest;
    tabId: string | null;
  } | null>(null);

  const available = Boolean(
    (platform.os === "android" || isDesktop) && nshPlatform.httpRequest &&
      nshPlatform.readSyncSecrets &&
      nshPlatform.saveSyncSecrets &&
      nshPlatform.clearSyncSecrets &&
      nshPlatform.readSyncTree &&
      nshPlatform.saveSyncTree &&
      nshPlatform.clearSyncTree &&
      nshPlatform.loadOutbound &&
      nshPlatform.saveOutbound &&
      nshPlatform.clearOutbound &&
      nshPlatform.secureRandomB64 &&
      nshPlatform.setSyncLoginCapture
  );

  let closeLogin: (() => void) | undefined;
  let starting = false;
  const completeLogin = (code: string, state: string) => {
    const login = syncLogin();
    if (!login || !code || state !== login.request.state) return;
    syncLogin.set(null);
    if (!isDesktop) nshPlatform.setSyncLoginCapture?.(false, null);
    const tabId = login.tabId;
    if (tabId && options.controller.getSnapshot()?.tabs.some(tab => tab.id === tabId)) {
      options.run(options.controller.close(tabId));
    }
    void syncStore.connect(login.request, code)
      .then(() => syncStore.runSync())
      .catch(failure => options.onLoginError(classifySyncFailure(failure)));
  };

  let prevBookmarks: LocalBookmarkSnapshot | null = null;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let startupSynced = false;

  const scheduleSyncFromLocalChange = () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      if (syncStore.getState().connection === "connected") {
        void syncStore.runSync();
      }
    }, 8_000);
  };

  effect(() => {
    if (!available) return;
    const syncHttp: HttpTransport = {
      request: isDesktop ? desktopRequest : async (input) => {
        const response = JSON.parse(
          await nshPlatform.httpRequest!(JSON.stringify(input))
        ) as { status: number; headers?: Record<string, string>; body: string };
        return {
          status: response.status,
          headers: response.headers ?? {},
          body: response.body,
        };
      },
    };
    syncStore.attach(
      {
        readSecrets: () => nshPlatform.readSyncSecrets!(),
        saveSecrets: (json: string) => nshPlatform.saveSyncSecrets!(json),
        clearSecrets: () => nshPlatform.clearSyncSecrets!(),
        readTree: () => nshPlatform.readSyncTree!(),
        saveTree: (json: string) => nshPlatform.saveSyncTree!(json),
        clearTree: () => nshPlatform.clearSyncTree!(),
        readOutbound: () => nshPlatform.loadOutbound!(),
        saveOutbound: (json: string) => nshPlatform.saveOutbound!(json),
        clearOutbound: () => nshPlatform.clearOutbound!(),
      },
      syncHttp
    );

    syncStore.setLocalAdapter(
      createLocalBookmarkAdapter(options.controller, (id, guid) =>
        syncStore.assignRemoteGuid(id, guid)
      )
    );
    syncStore.setTabsSource(() => {
      const snap = options.controller.getSnapshot();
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
      getSnapshot: () => options.controller.getSnapshot(),
      createWorkspace: (name) => options.controller.workspace(name),
      renameWorkspace: (workspaceId, name) =>
        options.controller.renameWorkspace(workspaceId, name),
      removeWorkspace: (workspaceId) =>
        options.controller.removeWorkspace(workspaceId),
      moveWorkspace: (workspaceId, index) =>
        options.controller.moveWorkspace(workspaceId, index),
      activateWorkspace: (workspaceId) =>
        options.controller.activateWorkspace(workspaceId),
      createTab: (url, workspaceId) =>
        options.controller.createTab(url, workspaceId),
      closeTab: (tabId) => options.controller.close(tabId),
      renameTab: (tabId, title) => options.controller.rename(tabId, title),
      setFavorite: (tabId, favorite) =>
        options.controller.setFavorite(tabId, favorite),
      setPinned: (tabId, pinned) => options.controller.setPinned(tabId, pinned),
      syncPutFolder: (input) =>
        options.controller.applySyncBookmark((_, c) => c.syncPutFolder(input)),
      syncPutBookmark: (input) =>
        options.controller.applySyncBookmark((_, c) => c.syncPutBookmark(input)),
      syncRemoveFolder: (input) =>
        options.controller.applySyncBookmark((_, c) => c.syncRemoveFolder(input)),
      syncRemoveBookmark: (input) =>
        options.controller.applySyncBookmark((_, c) =>
          c.syncRemoveBookmark(input)
        ),
    };
    syncStore.setSpacesHost(spacesHost);

    const initial = options.controller.getSnapshot();
    prevBookmarks = initial ? localBookmarkSnapshot(initial) : null;

    const trackBookmarks = (receivedBookmark = false) => {
      if (syncStore.getState().credentialsUnavailable) return;
      const snap = options.controller.getSnapshot();
      if (!snap) return;
      const next = localBookmarkSnapshot(snap);
      if (prevBookmarks === null) {
        prevBookmarks = next;
        return;
      }
      const prev = prevBookmarks;
      prevBookmarks = next;
      const dirty = syncStore.noteBookmarkChanges(prev, next, receivedBookmark);
      if (dirty && syncStore.getState().connection === "connected") {
        scheduleSyncFromLocalChange();
      }
    };
    const unsubController = options.controller.subscribe(trackBookmarks);
    const unsubStore = syncStore.subscribe(() => {
      const wasLocked = syncState().credentialsUnavailable;
      const next = syncStore.getState();
      syncState.set(next);
      if (wasLocked && next.connection === "connected") trackBookmarks();
    });

    const subLogin = onHostEvent<{ code?: string; state?: string }>(
      "BrowserSyncLoginCode",
      (ev) => {
        if (!isDesktop && ev?.code && ev.state) completeLogin(ev.code, ev.state);
      }
    );

    void syncStore.load();

    cleanup(() => {
      unsubStore();
      unsubController();
      subLogin.remove();
      closeLogin?.();
      syncStore.setLocalAdapter(null);
      syncStore.setTabsSource(null);
      syncStore.setSpacesHost(null);
      if (debounceTimer) clearTimeout(debounceTimer);
    });
  });

  effect(() => {
    if (!available || startupSynced) return;
    if (!options.snapshot() || syncState().connection !== "connected") return;
    startupSynced = true;
    void syncStore.runSync();
  });

  effect(() => {
    if (lifecycle() === "active" && syncState().connection === "connected") {
      void syncStore.runSync();
    }
  });

  const panelState = computed<SyncStoreState>(() => {
    const current = syncState();
    return syncLogin() ? { ...current, connection: "connecting" } : current;
  });

  const startConnect = () => {
    if (!available || starting || syncLogin() || !nshPlatform.secureRandomB64) return;
    starting = true;
    void nshPlatform
      .secureRandomB64(128)
      .then((poolB64) => {
        const pool = decodeBase64Url(poolB64);
        let cursor = 0;
        const { url, request } = buildAuthorizationFlow((count) => {
          if (cursor + count > pool.length) {
            throw new Error("sync random pool exhausted");
          }
          const slice = pool.subarray(cursor, cursor + count);
          cursor += count;
          return slice;
        });
        if (isDesktop) {
          syncLogin.set({ request, tabId: null });
          closeLogin = openFirefoxLogin(url, request.state, code => {
            closeLogin = undefined;
            if (code) completeLogin(code, request.state);
            else syncLogin.set(null);
          });
          return;
        }
        const stale = (options.controller.getSnapshot()?.tabs ?? []).filter(
          (tab) => tab.id && tab.url.startsWith(`${FXA_ORIGIN}/`)
        );
        options.run(
          Promise.all(
            stale.map((tab) => options.controller.close(tab.id).catch(() => undefined))
          )
            .then(() => options.controller.createTab(url))
            .then((snap) => {
              const tabId = snap.activeTabId ?? null;
              nshPlatform.setSyncLoginCapture?.(true, tabId);
              syncLogin.set({ request, tabId });
              options.onLoginTabOpened(tabId);
            })
        );
      })
      .catch((failure) => {
        syncLogin.set(null);
        options.onLoginError(classifySyncFailure(failure));
      })
      .finally(() => { starting = false; });
  };

  const cancelConnect = () => {
    const login = syncLogin();
    if (!login) return;
    syncLogin.set(null);
    if (isDesktop) closeLogin?.();
    else nshPlatform.setSyncLoginCapture?.(false, null);
    if (login.tabId && options.controller.getSnapshot()?.tabs.some((t) => t.id === login.tabId)) {
      options.run(options.controller.close(login.tabId));
    }
  };

  const syncNow = (engine?: OptionalEngine) => {
    const current = syncStore.getState();
    if (engine && (current.syncing || current.connection !== "connected")) return;
    void syncStore.runSync(engine);
  };

  const disconnectFailed = signal(false);
  const disconnect = async () => {
    try {
      await syncStore.disconnect();
      disconnectFailed.set(false);
    } catch {
      disconnectFailed.set(true);
    }
  };

  return {
    available,
    state: syncState,
    panelState,
    startConnect,
    cancelConnect,
    syncNow,
    disconnect,
    disconnectFailed,
    retryLoad: () => syncStore.load(),
  };
}
