import { cleanup, effect, signal, type Accessor } from "nsh";
import {
  BrowserToolsStore,
  ExternalLinkDrain,
  parseBrowserTools,
  parseExternalLinks,
  type BrowserToolsConfig,
  type BrowserToolsUpdate,
} from "@/app/lib/browserWorkflows";
import {
  parseDownloadHistoryStatus,
  type DownloadHistoryStatus,
} from "@/domains/library/lib/downloadHistory";
import { onHostEvent } from "@/shared/platform/lib/nshHost";
import { nshPlatform } from "@/shared/platform/lib/nshPlatform";
import type { Snapshot } from "@/shared/core/types";

export interface ContentContextRequest {
  requestId: string;
  tabId: string;
  linkUri?: string;
  imageUri?: string;
  linkUrl?: string;
  imageUrl?: string;
  title?: string;
  altText?: string;
}

export interface DownloadEntry {
  id: string;
  filename: string;
  url: string;
  state: string;
  progress?: number;
  bytesRead?: number;
  totalBytes?: number;
  error?: string;
  updatedAt?: number;
}

export interface SecurityState {
  secure: boolean;
  host?: string;
  issuer?: string;
  subject?: string;
}

export interface FindResultState {
  tabId: string;
  current: number;
  total: number;
}

export interface TabLoadError {
  tabId: string;
  url?: string;
  category?: string;
  code?: number;
  security?: boolean;
  message?: string;
}

export interface ReaderTabState {
  active: boolean;
  readerable: boolean;
}

export interface NewWindowPayload {
  requestId: number;
  openerTabId: string;
  uri: string;
}

const DEFAULT_TOOLS_CONFIG: BrowserToolsConfig = {
  schema: 1,
  automaticMemorySaving: false,
  restoreSessions: true,
  trackingProtection: "standard",
  textScale: 1,
  sites: [],
};

export function createBrowserWorkflows(options: {
  snapshot: Accessor<Snapshot | null>;
  flush: () => Promise<void>;
  onExternalLink: (url: string, requestId: string) => Promise<void>;
  onNewWindow: (req: NewWindowPayload) => void;
  onCommand: (command: string) => void;
  onPreview: (tabId: string, url: string) => void;
  onInputKey?: (key: string) => void;
  onFocusTab?: (tabId: string) => void;
  onCloseTab?: (tabId: string) => void;
  onNotice?: (message: string) => void;
  onError?: (message: string) => void;
}) {
  const ready = signal(false);
  const config = signal<BrowserToolsConfig>(DEFAULT_TOOLS_CONFIG);
  const progress = signal<Record<string, { loading: boolean; progress: number }>>({});
  const mediaPlaying = signal<Record<string, boolean>>({});
  const security = signal<Record<string, SecurityState>>({});
  const loadErrors = signal<Record<string, TabLoadError>>({});
  const readerState = signal<Record<string, ReaderTabState>>({});
  const findResult = signal<FindResultState | null>(null);
  const contextMenu = signal<ContentContextRequest | null>(null);
  const downloads = signal<DownloadEntry[]>([]);
  const downloadHistoryStatus = signal<DownloadHistoryStatus>({
    state: "ready",
    message: "",
    canReset: false,
  });
  const textScale = signal<number>(1);
  const windowFocused = signal<boolean>(true);

  const toolsStore = new BrowserToolsStore(
    async (next) => {
      await nshPlatform.configureBrowserTools(JSON.stringify(next));
    },
    (published) => {
      config.set(published);
      textScale.set(published.textScale);
    },
    async () => parseBrowserTools(await nshPlatform.initializeBrowserTools())
  );

  const refreshDownloads = async () => {
    try {
      const raw = await nshPlatform.listDownloads();
      const parsed = JSON.parse(raw || "[]");
      if (Array.isArray(parsed)) downloads.set(parsed as DownloadEntry[]);
    } catch {
      // Ignore host absence.
    }
    try {
      const statusRaw = await nshPlatform.getDownloadHistoryStatus();
      downloadHistoryStatus.set(parseDownloadHistoryStatus(statusRaw));
    } catch {
      // Ignore host absence.
    }
  };

  const drainLinks = new ExternalLinkDrain({
    pending: async () => parseExternalLinks(await nshPlatform.pendingExternalLinks()),
    open: (url, requestId) => options.onExternalLink(url, requestId),
    flush: () => options.flush(),
    acknowledge: (id) => nshPlatform.acknowledgeExternalLink(id),
    reject: (id) => nshPlatform.rejectExternalLink(id),
  });

  const drainShortcuts = async () => {
    try {
      const raw = await nshPlatform.pendingShortcutCommands?.();
      if (!raw) return;
      const list = JSON.parse(raw) as unknown;
      if (Array.isArray(list)) {
        for (const cmd of list) {
          if (typeof cmd === "string" && cmd) options.onCommand(cmd);
        }
      }
    } catch {
      // Optional on desktop/headless.
    }
  };

  const saveConfig = (update: BrowserToolsUpdate) => toolsStore.save(update);

  effect(() => {
    let active = true;
    void nshPlatform
      .initializeBrowserTools()
      .then((raw) => {
        if (!active) return;
        try {
          toolsStore.initialize(parseBrowserTools(raw));
        } catch {
          toolsStore.initialize(DEFAULT_TOOLS_CONFIG);
        }
        ready.set(true);
      })
      .catch(() => {
        if (active) {
          toolsStore.initialize(DEFAULT_TOOLS_CONFIG);
          ready.set(true);
        }
      });

    void refreshDownloads();
    void drainLinks.run().catch((err) =>
      options.onError?.(err instanceof Error ? err.message : String(err))
    );
    void drainShortcuts();

    const subs = [
      onHostEvent<{ tabId: string; loading: boolean; progress: number }>(
        "BrowserProgress",
        (ev) => {
          if (!ev?.tabId) return;
          progress.update((prev) => ({
            ...prev,
            [ev.tabId]: { loading: Boolean(ev.loading), progress: Number(ev.progress ?? 0) },
          }));
        }
      ),
      onHostEvent<{ tabId: string; playing: boolean }>("BrowserMedia", (ev) => {
        if (!ev?.tabId) return;
        mediaPlaying.update((prev) => ({
          ...prev,
          [ev.tabId]: Boolean(ev.playing),
        }));
      }),
      onHostEvent<{
        tabId: string;
        secure: boolean;
        host?: string;
        issuer?: string;
        subject?: string;
      }>("BrowserSecurity", (ev) => {
        if (!ev?.tabId) return;
        security.update((prev) => ({
          ...prev,
          [ev.tabId]: {
            secure: Boolean(ev.secure),
            host: ev.host,
            issuer: ev.issuer,
            subject: ev.subject,
          },
        }));
      }),
      onHostEvent<FindResultState>("BrowserFindResult", (ev) => {
        if (!ev?.tabId) return;
        findResult.set({
          tabId: ev.tabId,
          current: Number(ev.current ?? 0),
          total: Number(ev.total ?? 0),
        });
      }),
      onHostEvent<TabLoadError>("BrowserLoadError", (ev) => {
        if (!ev?.tabId) return;
        loadErrors.update((prev) => ({ ...prev, [ev.tabId]: ev }));
      }),
      onHostEvent<{ tabId: string; active: boolean; readerable?: boolean; eligible?: boolean }>(
        "BrowserReaderState",
        (ev) => {
          if (!ev?.tabId) return;
          readerState.update((prev) => ({
            ...prev,
            [ev.tabId]: {
              active: Boolean(ev.active),
              readerable: Boolean(ev.readerable ?? ev.eligible),
            },
          }));
        }
      ),
      onHostEvent<ContentContextRequest>("BrowserContentContextMenu", (ev) => {
        if (!ev?.requestId || !ev?.tabId) return;
        const linkUri = ev.linkUri ?? ev.linkUrl;
        const imageUri = ev.imageUri ?? ev.imageUrl;
        contextMenu.set({
          ...ev,
          linkUri,
          imageUri,
          linkUrl: linkUri,
          imageUrl: imageUri,
        });
      }),
      onHostEvent<{ tabId: string; requestId: string; trigger: string }>("BrowserLinkPreview", (ev) => {
        if (!ev?.tabId || !ev.requestId) return;
        const eligible = () => options.snapshot()?.tabs.some(tab => tab.id === ev.tabId && !tab.suspended && !tab.panel &&
          (ev.trigger === "alt" || (ev.trigger === "cross-site" && (tab.favorite || tab.pinned))));
        if (!eligible()) return;
        void nshPlatform.consumeContentContext(ev.requestId, "link").then(url => {
          if (url && eligible()) options.onPreview(ev.tabId, url);
        }).catch(error => options.onError?.(String(error)));
      }),
      onHostEvent("BrowserDownloadsChanged", () => {
        void refreshDownloads();
      }),
      onHostEvent<{ filename?: string }>("BrowserDownload", (ev) => {
        void refreshDownloads();
        if (ev?.filename) options.onNotice?.(ev.filename);
      }),
      onHostEvent<{ error?: string }>("BrowserDownloadFailed", (ev) => {
        void refreshDownloads();
        if (ev?.error) options.onError?.(ev.error);
      }),
      onHostEvent<NewWindowPayload>("BrowserNewWindow", (ev) => {
        if (ev && typeof ev.requestId === "number") options.onNewWindow(ev);
      }),
      onHostEvent<{ command?: string }>("BrowserCommand", (ev) => {
        if (ev?.command) options.onCommand(ev.command);
      }),
      onHostEvent<{ key?: string }>("BrowserInputKey", (ev) => {
        if (ev?.key) options.onInputKey?.(ev.key);
      }),
      onHostEvent("BrowserExternalLinksChanged", () => {
        void drainLinks.run().catch((err) =>
          options.onError?.(err instanceof Error ? err.message : String(err))
        );
      }),
      onHostEvent<{ focused?: boolean }>("BrowserWindowFocus", (ev) => {
        windowFocused.set(Boolean(ev?.focused));
      }),
      onHostEvent<{ tabId?: string }>("BrowserFocusWindow", (ev) => {
        if (ev?.tabId) options.onFocusTab?.(ev.tabId);
      }),
      onHostEvent<{ tabId?: string }>("BrowserCloseWindow", (ev) => {
        if (ev?.tabId) options.onCloseTab?.(ev.tabId);
      }),
      onHostEvent<{ textScale?: number }>("BrowserTextScale", (ev) => {
        if (typeof ev?.textScale === "number") {
          toolsStore.acceptTextScale(ev.textScale);
        }
      }),
      onHostEvent<{ tabId?: string }>("BrowserSessionRecovered", (ev) => {
        if (!ev?.tabId) return;
        loadErrors.update((prev) => {
          const next = { ...prev };
          delete next[ev.tabId!];
          return next;
        });
      }),
    ];

    cleanup(() => {
      active = false;
      for (const s of subs) s.remove();
    });
  });

  const clearLoadError = (tabId: string) => {
    loadErrors.update((prev) => {
      if (!(tabId in prev)) return prev;
      const next = { ...prev };
      delete next[tabId];
      return next;
    });
  };

  return {
    ready,
    config,
    saveConfig,
    progress,
    mediaPlaying,
    security,
    loadErrors,
    clearLoadError,
    readerState,
    findResult,
    contextMenu,
    closeContextMenu: () => contextMenu.set(null),
    downloads,
    downloadHistoryStatus,
    refreshDownloads,
    textScale,
    windowFocused,
  };
}
