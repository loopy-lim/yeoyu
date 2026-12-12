import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AppState, DeviceEventEmitter } from "react-native";
import { controller } from "@/app/lib/controllerRuntime";
import { platform } from "@/shared/platform/lib/platform";
import { BrowserToolsStore, ExternalLinkDrain, parseBrowserTools, parseExternalLinks, retainLiveTabs, type BrowserToolsConfig, type BrowserToolsUpdate } from "@/app/lib/browserWorkflows";
import type { ReaderTabState } from "@/domains/navigation/lib/readerMode";
import type { Snapshot } from "@generated/types";

export interface BrowserSecurity {
  tabId: string;
  origin: string;
  host: string;
  secure: boolean;
  known?: boolean;
  exception: boolean;
  mixedActive: boolean;
  mixedPassive: boolean;
  issuer?: string;
  expiresAt?: number;
}

export interface BrowserContentRequest {
  requestId: string;
  tabId: string;
  linkUri?: string;
  imageUri?: string;
  title?: string;
}
export type ContentAction = "open" | "privateOpen" | "split" | "preview" | "download" | "copy" | "share";

export function useBrowserWorkflows(options: {
  onError(message: string): void;
  onNotice(message: string): void;
  externalLinksReady: boolean;
  onExternalTab(snapshot: Snapshot, routed: boolean, returnToTabId?: string): void;
  onContentTab(snapshot: Snapshot, sourceId: string, mode: "tab" | "split" | "preview"): void;
  canPreviewTab?(tabId: string): boolean;
  /** A page left for another app; temporary surfaces (Little Arc) can dismiss themselves. */
  onExternalHandoff?(tabId: string): void;
  onCommand(command: string): void;
}) {
  const callbacks = useRef(options);
  useLayoutEffect(() => { callbacks.current = options; }, [options]);
  const [ready, setReady] = useState(false);
  const [startupError, setStartupError] = useState("");
  const [config, setConfig] = useState<BrowserToolsConfig | null>(null);
  const [settings] = useState(() => new BrowserToolsStore(
    (next) => platform.configureBrowserTools(JSON.stringify(next)),
    setConfig,
    async () => parseBrowserTools(await platform.initializeBrowserTools()),
  ));
  const [security, setSecurity] = useState<Record<string, BrowserSecurity>>({});
  const [readerStates, setReaderStates] = useState<Record<string, ReaderTabState>>({});
  const [context, setContext] = useState<BrowserContentRequest | null>(null);
  const contextRequest = useRef<BrowserContentRequest | null>(null);
  const [startupAttempt, retryStartup] = useState(0);
  const [links] = useState(() => new ExternalLinkDrain({
    pending: async () => parseExternalLinks(await platform.pendingExternalLinks()),
    open: async (url, id) => {
      const { snapshot, routed, replay, returnToTabId } = await controller.openExternal(id, url);
      if (!replay) callbacks.current.onExternalTab(snapshot, routed, returnToTabId);
    },
    flush: () => controller.flush(),
    acknowledge: (id) => platform.acknowledgeExternalLink(id),
    reject: (id) => platform.rejectExternalLink(id),
  }));

  // Initialization itself can quarantine a corrupt saved session. Listen before
  // requesting it, while the first Surface is still behind the ready gate.
  useEffect(() => {
    const subscription = DeviceEventEmitter.addListener("BrowserSessionStorageError", (event: { message: string }) => callbacks.current.onError(event.message));
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    let live = true;
    setStartupError("");
    void Promise.resolve().then(() => platform.initializeBrowserTools()).then((json) => {
      if (!live) return;
      settings.initialize(parseBrowserTools(json));
      setReady(true);
    }).catch((error) => {
      if (live) setStartupError(String(error));
    });
    return () => { live = false; };
  }, [settings, startupAttempt]);

  useEffect(() => {
    if (!ready) return;
    let live = true;
    // Launcher shortcuts queue natively through the cold-start gap; one drain
    // per React mount replays them as browser commands. Warm taps deliver
    // live as BrowserCommand events instead.
    void Promise.resolve()
      .then(() => platform.pendingShortcutCommands?.() ?? "[]")
      .then((json) => {
        if (!live) return;
        for (const command of JSON.parse(json) as string[]) callbacks.current.onCommand(command);
      })
      .catch(() => {});
    return () => { live = false; };
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    let live = true;
    const report = (error: unknown) => { if (live) callbacks.current.onError(String(error)); };
    const valid = (id: string) => controller.snapshot?.tabs.some((tab) => tab.id === id && !tab.suspended) === true;
    const subscriptions = [
      DeviceEventEmitter.addListener("BrowserSecurity", (event: BrowserSecurity) => {
        if (valid(event.tabId)) setSecurity((old) => ({ ...old, [event.tabId]: event }));
      }),
      DeviceEventEmitter.addListener(
        "BrowserReaderState",
        (event: { tabId: string; readerable: boolean; active: boolean }) => {
          if (valid(event.tabId)) {
            setReaderStates((old) => ({
              ...old,
              [event.tabId]: {
                readerable: Boolean(event.readerable),
                active: Boolean(event.active),
              },
            }));
          }
        }
      ),
      DeviceEventEmitter.addListener("BrowserExternalLinkFailed", (event: { error: string }) => report(event.error)),
      DeviceEventEmitter.addListener("BrowserExternalNavigationFailed", (event: { tabId: string; error: string }) => { if (valid(event.tabId)) report(event.error); }),
      DeviceEventEmitter.addListener("BrowserExternalNavigationHandoff", (event: { tabId: string }) => { if (valid(event.tabId)) callbacks.current.onExternalHandoff?.(event.tabId); }),
      DeviceEventEmitter.addListener("BrowserTextScale", (event: { textScale: number }) => {
        settings.acceptTextScale(event.textScale);
      }),
      DeviceEventEmitter.addListener("BrowserLinkPreview", (event: { tabId: string; requestId: string; trigger: string }) => {
        const source = () => controller.snapshot?.tabs.find(tab => tab.id === event.tabId && !tab.suspended &&
          callbacks.current.canPreviewTab?.(tab.id) && (event.trigger === "route" && !tab.private || event.trigger === "alt" || (event.trigger === "cross-site" && (tab.pinned || tab.favorite))));
        if (!source()) return;
        void platform.consumeContentContext(event.requestId, "link").then(async url => {
          const tab = source();
          if (!live || !tab || !/^https?:\/\//i.test(url)) return;
          const space = tab.favorite ? controller.snapshot!.activeWorkspaceId : tab.workspaceId;
          const routed = event.trigger === "route";
          const next = routed ? await controller.openLink(url, space) : await controller.createTab(url, space, { private: !!tab.private });
          if (live) callbacks.current.onContentTab(next, tab.id, routed ? "tab" : "preview");
        }).catch(report);
      }),
      DeviceEventEmitter.addListener("BrowserContentContextMenu", (event: BrowserContentRequest) => {
        if (valid(event.tabId)) { contextRequest.current = event; setContext(event); }
      }),
      DeviceEventEmitter.addListener("BrowserSessionBlocked", (event: { tabId: string; reason: string }) => {
        if (valid(event.tabId)) callbacks.current.onError(`Page recovery paused: ${event.reason}. Use Reload to try again.`);
      }),
    ];
    const unsubscribe = controller.subscribe(() => {
      const tabs = controller.snapshot?.tabs;
      if (tabs) {
        const liveIds = new Set(tabs.map((tab) => tab.id));
        const activeIds = new Set(tabs.filter((tab) => !tab.suspended).map((tab) => tab.id));
        setSecurity((old) => retainLiveTabs(old, liveIds));
        setReaderStates((old) => retainLiveTabs(old, activeIds));
      }
    });
    return () => { live = false; unsubscribe(); subscriptions.forEach((subscription) => subscription.remove()); };
  }, [ready, settings]);

  useEffect(() => {
    if (!ready || !options.externalLinksReady) return;
    let live = true;
    const drain = () => {
      void links.run().catch(error => { if (live) callbacks.current.onError(String(error)); });
    };
    const changed = DeviceEventEmitter.addListener("BrowserExternalLinksChanged", drain);
    const app = AppState.addEventListener("change", state => { if (state === "active") drain(); });
    drain();
    return () => { live = false; changed.remove(); app.remove(); };
  }, [links, options.externalLinksReady, ready]);

  const saveConfig = useCallback((update: BrowserToolsUpdate) => settings.save(update), [settings]);

  const setReaderMode = useCallback(async (tabId: string, enabled: boolean) => {
    try {
      const active = await platform.setReaderMode?.(tabId, enabled);
      if (typeof active === "boolean") {
        setReaderStates((old) => ({
          ...old,
          [tabId]: {
            readerable: active || Boolean(old[tabId]?.readerable),
            active,
          },
        }));
      }
      return Boolean(active);
    } catch (error) {
      callbacks.current.onError(String(error));
      return false;
    }
  }, []);

  const selectContext = useCallback(async (requestId: string, target: "link" | "image", action: ContentAction) => {
    try {
      const request = contextRequest.current;
      if (!request || request.requestId !== requestId) throw new Error("This page action has expired");
      const before = controller.snapshot;
      const source = before?.tabs.find((tab) => tab.id === request.tabId && !tab.suspended);
      if (!source || !before) throw new Error("The source tab is no longer available");
      const url = await platform.consumeContentContext(requestId, target);
      if (action === "open" || action === "privateOpen" || action === "split" || action === "preview") {
        const live = controller.snapshot?.tabs.find((tab) => tab.id === source.id && !tab.suspended);
        if (!live || !!live.private !== !!source.private) throw new Error("The source tab is no longer available");
        const mode = action === "split" || action === "preview" ? action : "tab";
        const space = live.favorite ? before.activeWorkspaceId : live.workspaceId;
        const snapshot = action === "open" && !live.private ? await controller.openLink(url, space) : await controller.createTab(url,
          space,
          { private: action === "privateOpen" || !!live.private },
          mode === "split" ? next => [live.id, ...(next.activeTabId ? [next.activeTabId] : [])] : undefined);
        callbacks.current.onContentTab(snapshot, live.id, mode);
      }
      else if (action === "download") { await platform.downloadUrl(source.id, url); }
      else if (action === "copy") { platform.copyToClipboard(url); callbacks.current.onNotice("Link copied"); }
      else await platform.shareUrl(url);
    } catch (error) { callbacks.current.onError(String(error)); }
    finally {
      if (contextRequest.current?.requestId === requestId) contextRequest.current = null;
      setContext((old) => old?.requestId === requestId ? null : old);
    }
  }, []);

  return { ready, startupError, retryStartup: () => retryStartup((v) => v + 1), config, saveConfig, security, readerStates, setReaderMode, context, selectContext, closeContext: () => { contextRequest.current = null; setContext(null); } };
}
