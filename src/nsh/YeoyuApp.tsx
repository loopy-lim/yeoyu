import {
  cleanup,
  computed,
  effect,
  pixelRatio,
  signal,
  Text,
  View,
  windowSize,
  type ViewRef,
} from "nsh";
import { BackHandler } from "nsh/mobile";
import { Menu, Window } from "nsh/desktop";
import { claimDesktopTab, desktopWindowTabs, focusDesktopTab, releaseDesktopTab } from "./desktopWindows";
import { YeoyuWindow } from "./components/YeoyuWindow";
import { desktopMenu } from "./desktopMenu";
import { nshController } from "@/app/lib/nshControllerRuntime";
import { history, type HistoryEntry } from "@/domains/navigation/lib/history";
import { CommandRegistry, productCommandIds } from "@/domains/settings/lib/commandRegistry";
import { peekToolbar } from "@/domains/settings/lib/toolbar";
import { detachGridPane, gridLayoutFor } from "@/domains/workspaces/lib/gridTabs";
import { restoreSavedSplit } from "@/domains/workspaces/lib/savedSplit";
import { compatiblePanes, paneStyle, splitSource } from "./panes";
import { GroupEditor, TabNameEditor } from "./components/WorkspaceEditors";
import { NEW_TAB_URL } from "@/domains/tabs/constants/tabDefaults";
import { rememberClosedTab, type ClosedTab } from "@/domains/tabs/lib/recentlyClosedTabs";
import { partitionTabs } from "@/domains/tabs/lib/tabArchive";
import {
  libraryItemsForSpace,
} from "@/domains/workspaces/lib/sidebarModel";
import {
  clampSplitRatio,
  commitSplitDrop,
  dropZoneAt,
  paneIds,
  type SplitLayout,
} from "@/domains/workspaces/lib/splitLayout";
import { SplitDivider } from "./components/SplitDivider";
import { sidebarSizing } from "@/domains/workspaces/lib/sidebarSizing";
import type { SplitGroup, Snapshot, Tab } from "@/shared/core/types";
import {
  BrowserSurface,
  BrowserSurfaceCommands,
  isDesktop,
  type BrowserSurfaceRef,
  type Navigation,
} from "@/shared/platform/component/NshBrowserSurface";
import { onHostEvent } from "@/shared/platform/lib/nshHost";
import { desktopHost } from "@/shared/platform/lib/desktopHost";
import { nshPlatform } from "@/shared/platform/lib/nshPlatform";
import { phoneSize, size } from "@/shared/ui/constants/theme";
import { createBrowserExtensions } from "./hooks/useBrowserExtensions";
import { createBrowserPreferences } from "./hooks/useBrowserPreferences";
import { createBrowserWorkflows } from "./hooks/useBrowserWorkflows";
import { createConsentPermissions } from "./hooks/useConsentPermissions";
import { createFirefoxSync } from "./hooks/useFirefoxSync";
import { createInputViewport } from "./hooks/useInputViewport";
import { createPictureInPicture } from "./hooks/usePictureInPicture";
import { createWindowTabs } from "./hooks/useWindowTabs";
import {
  BoostsDialog,
  BookmarksDialog,
  CommandPaletteDialog,
  HistoryDialog,
  KeyboardSettingsDialog,
  PermissionDialog,
} from "./components/dialogs";
import {
  AddressBox,
  AddressTrigger,
  BrowserContentMenu,
  FindBar,
  LoadBar,
  NewTabPage,
  PhoneBottomBar,
} from "./components/navigation";
import { ExtensionActionsBar, SettingsDialog } from "./components/settings";
import {
  SidebarExpanded,
  SidebarRail,
  SpaceSwitcherDialog,
  TabOverview,
} from "./components/sidebar";
import { I18nProvider, useI18n } from "./ui/i18n";
import { PaperSurface } from "./ui/PaperSurface";
import { ActionMenu, IconButton, UiButton, type MenuItem } from "./ui/primitives";
import { ThemeScope } from "./ui/theme";

const COMPACT_WIDTH_THRESHOLD = 840;

export function YeoyuApp() {
  const snapshot = signal<Snapshot | null>(null);
  const navMap = signal<Record<string, Navigation>>({});
  const split = signal<SplitLayout | null>(null);
  const focusedPaneId = signal<string | null>(null);
  const littleArcTabId = signal<string | null>(null);
  const previewSource = signal<string | null>(null);
  const groupEditor = signal<"save" | "manage" | null>(null);
  const renameTab = signal<Tab | null>(null);
  let previewPending = false;
  const closedTabs = signal<ClosedTab[]>([]);
  const historyEntries = signal<HistoryEntry[]>([]);
  const notice = signal<string | null>(null);
  const errorBanner = signal<string | null>(null);

  // Modal/sheet toggles
  const addressOpen = signal(false);
  const findOpen = signal(false);
  const tabOverviewOpen = signal(false);
  const spacesOpen = signal(false);
  const historyOpen = signal(false);
  const bookmarksOpen = signal(false);
  const commandPaletteOpen = signal(false);
  const settingsOpen = signal(false);
  const boostsOpen = signal(false);
  const keyboardOpen = signal(false);
  const phoneDrawerOpen = signal(false);
  const menuTab = signal<Tab | null>(null);

  const surfaceRefs = new Map<string, BrowserSurfaceRef>();
  let noticeTimer: ReturnType<typeof setTimeout> | null = null;

  const flashNotice = (msg: string) => {
    notice.set(msg);
    if (noticeTimer) clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => notice.set(null), 2600);
  };

  const reportError = (err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    errorBanner.set(msg);
  };

  const run = (promise: Promise<unknown>) => {
    void promise.catch(reportError);
  };

  const windowTabs = isDesktop ? desktopWindowTabs : createWindowTabs();

  const workflows = createBrowserWorkflows({
    snapshot,
    flush: () => nshController.flush(),
    onExternalLink: async (url, requestId) => {
      const snap = await nshController.openExternal(requestId, url);
      if (prefs.ui().externalLinksInLittleArc && snap.activeTabId) {
        littleArcTabId.set(snap.activeTabId);
        prefs.update({ type: "setLittleArcActiveTab", id: snap.activeTabId });
      }
    },
    onPreview: (id, url) => openPreview(id, url),
    onNewWindow: (req) => {
      run(nshController.openWindow(req));
    },
    onCommand: (command) => {
      executeCommand(command);
    },
    onFocusTab: (id) => {
      run(nshController.activate(id));
    },
    onCloseTab: (id) => {
      closeTab(id);
    },
    onNotice: flashNotice,
    onError: reportError,
  });

  const prefs = createBrowserPreferences({
    snapshot,
    textScale: workflows.textScale,
    onError: reportError,
  });

  const consent = createConsentPermissions();
  const inputViewport = createInputViewport(() => "main");

  const activeWorkspace = computed(() => {
    const snap = snapshot();
    if (!snap) return null;
    return (
      snap.workspaces.find((ws) => ws.id === snap.activeWorkspaceId) ??
      snap.workspaces[0] ??
      null
    );
  });

  const spaceTabs = computed(() => {
    const snap = snapshot();
    const ws = activeWorkspace();
    if (!snap || !ws) return [];
    const windowed = new Set(windowTabs());
    return snap.tabs.filter(
      (tab) =>
        !tab.panel &&
        !windowed.has(tab.id) &&
        (tab.favorite || tab.workspaceId === ws.id)
    );
  });

  const liveSplit = computed(() => {
    const cur = split();
    const snap = snapshot();
    if (!cur || !snap) return null;
    return compatiblePanes(spaceTabs(), cur) ? cur : null;
  });

  const partitioned = computed(() => {
    const ws = activeWorkspace();
    const days = prefs.ui().tabArchiveDays;
    const all = spaceTabs().filter(
      (t) => !t.favorite && !t.pinned && !t.private && t.workspaceId === ws?.id
    );
    const protectedIds = new Set<string | null | undefined>([
      snapshot()?.activeTabId,
      focusedPaneId(),
      littleArcTabId(),
      ...(liveSplit() ? paneIds(liveSplit()!) : []),
      ...Object.entries(workflows.mediaPlaying())
        .filter(([, playing]) => playing)
        .map(([id]) => id),
    ]);
    return partitionTabs(all, days, Date.now(), protectedIds, workflows.config().sites);
  });

  const favorites = computed(() => spaceTabs().filter((t) => t.favorite && !t.private));
  const pinnedTabs = computed(() => {
    const ws = activeWorkspace();
    return spaceTabs().filter(
      (t) => t.pinned && !t.favorite && !t.private && t.workspaceId === ws?.id
    );
  });
  const privateTabs = computed(() => {
    const ws = activeWorkspace();
    return spaceTabs().filter((t) => t.private && t.workspaceId === ws?.id);
  });

  const activeTabId = computed(() => {
    const overlay = littleArcTabId();
    if (overlay && snapshot()?.activeTabId === overlay) return overlay;
    const focus = focusedPaneId();
    const sp = liveSplit();
    if (sp && focus && paneIds(sp).includes(focus)) return focus;
    return snapshot()?.activeTabId ?? null;
  });

  const activeTab = computed(() => {
    const id = activeTabId();
    const snap = snapshot();
    if (!id || !snap) return null;
    return snap.tabs.find((t) => t.id === id) ?? null;
  });

  const visiblePaneIds = computed(() => {
    const sp = liveSplit();
    if (sp) return paneIds(sp);
    const id = activeTabId();
    return id ? [id] : [];
  });

  const anyModalOpen = computed(
    () =>
      addressOpen() ||
      tabOverviewOpen() ||
      spacesOpen() ||
      historyOpen() ||
      bookmarksOpen() ||
      commandPaletteOpen() ||
      settingsOpen() ||
      boostsOpen() ||
      keyboardOpen() ||
      Boolean(consent.activePrompt()) ||
      Boolean(menuTab() || groupEditor() || renameTab())
  );

  const extensions = createBrowserExtensions({
    activeTabId,
    onTabRequest: async (req) => {
      try {
        await nshController.applyExtensionTabRequest(
          req.tabId,
          req.action,
          () => Promise.resolve(true)
        );
        return true;
      } catch {
        return false;
      }
    },
    onError: reportError,
  });

  const pip = createPictureInPicture({
    autoEnabled: () => prefs.ui().autoPictureInPicture,
    targetTabId: activeTabId,
    visibleTabIds: visiblePaneIds,
    blocked: anyModalOpen,
  });

  const sync = createFirefoxSync({
    controller: nshController,
    snapshot,
    run,
    onLoginTabOpened: () => {
      settingsOpen.set(false);
    },
    onLoginError: (kind) => reportError(`Sync failed: ${kind}`),
  });

  const registry = new CommandRegistry();

  // Initialize controller + history + back handler.
  effect(() => {
    history.attach({
      read: () => nshPlatform.readHistory(),
      save: (json) => nshPlatform.saveHistory(json),
    });
    const unsubHist = history.subscribe(() => {
      historyEntries.set([...history.entries]);
    });
    void history.load().then(() => historyEntries.set([...history.entries]));

    const unsubCtrl = nshController.subscribe(() => {
      const next = nshController.snapshot;
      snapshot.set(next);
      const overlay = littleArcTabId();
      const source = previewSource();
      if (overlay && (next?.activeTabId !== overlay || !next?.tabs.some(tab => tab.id === overlay && !tab.suspended))) {
        previewSource.set(null);
        littleArcTabId.set(null);
        prefs.update({ type: "setLittleArcActiveTab", id: null });
        if (source && next?.tabs.some(tab => tab.id === overlay)) run(nshController.close(overlay));
      }
      const layout = split();
      const active = next?.activeTabId;
      const previewing = previewPending || (source && overlay === active);
      if (layout && (!liveSplit() || (!previewing && !paneIds(layout).includes(active ?? "")))) {
        split.set(null);
        focusedPaneId.set(null);
      } else if (layout && active && paneIds(layout).includes(active)) {
        focusedPaneId.set(active);
      }
    });
    void nshController
      .initialize()
      .then(() => {
        snapshot.set(nshController.snapshot);
      })
      .catch(reportError);

    const subNav = onHostEvent<Navigation>("BrowserNavigation", (ev) => {
      if (!ev?.tabId) return;
      handleSurfaceNavigation(ev);
    });

    const stopBack = BackHandler.on("press", () => {
      if (groupEditor()) { groupEditor.set(null); return true; }
      if (renameTab()) { renameTab.set(null); return true; }
      if (menuTab()) { menuTab.set(null); return true; }
      if (findOpen()) { findOpen.set(false); return true; }
      if (addressOpen()) { addressOpen.set(false); return true; }
      if (phoneDrawerOpen()) { phoneDrawerOpen.set(false); return true; }
      if (littleArcTabId()) { dismissLittleArc(); return true; }
      if (settingsOpen()) { settingsOpen.set(false); return true; }
      if (tabOverviewOpen()) { tabOverviewOpen.set(false); return true; }
      if (spacesOpen()) { spacesOpen.set(false); return true; }
      if (historyOpen()) { historyOpen.set(false); return true; }
      if (bookmarksOpen()) { bookmarksOpen.set(false); return true; }
      if (commandPaletteOpen()) { commandPaletteOpen.set(false); return true; }
      const id = activeTabId();
      if (id && navMap()[id]?.canGoBack) {
        BrowserSurfaceCommands.goBack(surfaceRefs.get(id));
        return true;
      }
      return false;
    });

    cleanup(() => {
      unsubCtrl();
      unsubHist();
      subNav.remove();
      stopBack();
      if (noticeTimer) clearTimeout(noticeTimer);
    });
  });

  // Keep Rust controller aware of archived & windowed tab exclusions.
  effect(() => {
    nshController.setTabExclusions(partitioned().archived, windowTabs());
  });

  // Notify Android input router when chrome modals are open.
  effect(() => {
    nshPlatform.setChromeModalActive?.(anyModalOpen());
  });

  // Rehydrate crash-recovered Little Arc tab once preferences & snapshot load.
  effect(() => {
    const recovered = prefs.ui().littleArcActiveTabId;
    const snap = snapshot();
    if (!recovered || !snap) return;
    if (snap.activeTabId === recovered && snap.tabs.some((t) => t.id === recovered)) {
      littleArcTabId.set(recovered);
    } else {
      prefs.update({ type: "setLittleArcActiveTab", id: null });
    }
  });

  const handleSurfaceNavigation = (ev: Navigation) => {
    navMap.update((prev) => ({ ...prev, [ev.tabId]: ev }));
    const tab = snapshot()?.tabs.find((t) => t.id === ev.tabId);
    if (tab && !tab.private && ev.url && ev.url !== NEW_TAB_URL) {
      history.record(ev.url, ev.title || ev.url);
    }
    run(nshController.navigated(ev));
  };

  const openPreview = (sourceId: string, url: string) => {
    const source = splitSource(spaceTabs(), sourceId);
    if (!source || previewPending || littleArcTabId() || !/^https?:\/\//i.test(url)) return;
    previewPending = true;
    run(nshController.createTab(url, snapshot()!.activeWorkspaceId, { private: !!source.private })
      .then(next => {
        const id = next.activeTabId;
        if (!id) return;
        if (!splitSource(spaceTabs(), sourceId) || littleArcTabId()) {
          return nshController.close(id);
        }
        previewSource.set(sourceId);
        littleArcTabId.set(id);
      }).finally(() => { previewPending = false; }));
  };

  const dismissLittleArc = () => {
    const id = littleArcTabId();
    const source = previewSource();
    previewSource.set(null);
    littleArcTabId.set(null);
    prefs.update({ type: "setLittleArcActiveTab", id: null });
    if (id) run(nshController.close(id, source && splitSource(spaceTabs(), source) ? source : undefined));
  };

  const promoteLittleArc = () => {
    const id = littleArcTabId();
    previewSource.set(null);
    split.set(null);
    littleArcTabId.set(null);
    prefs.update({ type: "setLittleArcActiveTab", id: null });
    if (id) run(nshController.activate(id));
  };

  const closeTab = (id: string) => {
    if (id === littleArcTabId()) {
      dismissLittleArc();
      return;
    }
    const tab = snapshot()?.tabs.find((t) => t.id === id);
    if (tab && !tab.private) {
      closedTabs.update((list) => rememberClosedTab(list, tab));
    }
    const curSplit = liveSplit();
    let returnTo: string | undefined;
    if (curSplit && paneIds(curSplit).includes(id)) {
      const remaining = paneIds(curSplit).filter((p) => p !== id);
      returnTo = remaining[0];
      if (remaining.length < 2) {
        split.set(null);
        focusedPaneId.set(remaining[0] ?? null);
      } else {
        split.set({
          ...curSplit,
          first: remaining[0]!,
          second: remaining[1]!,
          gridTail: remaining.slice(2),
        });
      }
    }
    run(nshController.close(id, returnTo));
  };

  const navigateActiveTo = (url: string) => {
    const id = activeTabId();
    if (!id) {
      run(nshController.createTab(url));
      return;
    }
    workflows.clearLoadError(id);
    const ref = surfaceRefs.get(id);
    if (ref) {
      BrowserSurfaceCommands.loadUrl(ref, url);
    } else {
      nshPlatform.loadTabUrl?.(id, url);
    }
    run(
      nshController.navigated({
        tabId: id,
        url,
        title: url,
        loading: true,
        canGoBack: false,
        canGoForward: false,
      })
    );
  };

  const showSplit = (layout: SplitLayout, focus: string) => {
    if (!compatiblePanes(spaceTabs(), layout)) return;
    split.set(layout);
    focusedPaneId.set(focus);
    if (snapshot()?.activeTabId !== focus) run(nshController.activate(focus));
  };

  const splitPreview = (orientation: SplitLayout["orientation"] = "horizontal") => {
    const first = previewSource();
    const second = littleArcTabId();
    if (!first || !second) return;
    const layout = { first, second, ratio: 0.5, orientation };
    if (!compatiblePanes(spaceTabs(), layout)) return;
    promoteLittleArc();
    showSplit(layout, second);
  };

  const splitUrl = (first: string, url: string, orientation: SplitLayout["orientation"] = "horizontal") => {
    const source = splitSource(spaceTabs(), first);
    if (!source) return;
    run(nshController.createTab(url, snapshot()!.activeWorkspaceId, { private: !!source.private },
      next => next.activeTabId ? [first, next.activeTabId] : [first]).then(next => {
      const second = next.activeTabId;
      if (second) showSplit({ first, second, orientation, ratio: 0.5 }, second);
    }));
  };

  let nextWindow = 0;
  const openWindow = async (id: string | null) => {
    if (!isDesktop) return nshPlatform.openInNewWindow?.(id);
    if (!id || focusDesktopTab(id) || littleArcTabId()) return;
    const next = await nshController.replaceWindowTab(id, snapshot()?.activeTabId ?? null);
    if (!next || next.activeTabId === id) return;
    split.set(null);
    const windowId = `reader-${++nextWindow}`;
    claimDesktopTab(windowId, id);
    try {
      const reader = Window.open(() => <YeoyuWindow windowId={windowId} initialTabId={id}
        mainSplit={liveSplit()} previewSource={previewSource()} />,
        { id: windowId, title: "Yeoyu", defaultSize: { width: 960, height: 720 } });
      reader.on("close", () => releaseDesktopTab(windowId));
    } catch (error) {
      releaseDesktopTab(windowId);
      throw error;
    }
  };

  const selectTab = (id: string) => {
    if (isDesktop && focusDesktopTab(id)) return;
    const layout = liveSplit();
    if (layout && !paneIds(layout).includes(id)) split.set(null);
    focusedPaneId.set(id);
    phoneDrawerOpen.set(false);
    run(nshController.activate(id));
  };

  const openSplitGroup = (group: SplitGroup) => {
    run(restoreSavedSplit(group,
      (url, workspace) => nshController.createTab(url, workspace),
      (first, ids) => nshController.activate(first, () => ids)
    ).then(layout => showSplit(layout, layout.first)));
  };

  const executeCommand = (command: string) => {
    const id = activeTabId();
    const tab = activeTab();
    const snap = snapshot();
    const layout = liveSplit();
    const slot = /^tab\.activate\.([1-9])$/.exec(command);
    if (slot) {
      const tabs = [...favorites(), ...pinnedTabs(), ...partitioned().open, ...privateTabs()];
      const target = tabs[slot[1] === "9" ? tabs.length - 1 : Number(slot[1]) - 1];
      if (target) selectTab(target.id);
      return;
    }
    switch (command) {
      case "tab.new":
        run(nshController.createTab(NEW_TAB_URL));
        break;
      case "private.newTab":
        run(nshController.createTab(NEW_TAB_URL, undefined, { private: true }));
        break;
      case "tab.close":
        if (id) closeTab(id);
        break;
      case "tab.reopen": {
        const [last, ...rest] = closedTabs();
        if (last) {
          closedTabs.set(rest);
          run(nshController.createTab(last.url, last.workspaceId));
        }
        break;
      }
      case "tab.next":
      case "tab.prev": {
        const tabs = spaceTabs();
        if (tabs.length < 2 || !id) break;
        const idx = tabs.findIndex((t) => t.id === id);
        if (idx < 0) break;
        const nextIdx =
          command === "tab.next"
            ? (idx + 1) % tabs.length
            : (idx - 1 + tabs.length) % tabs.length;
        selectTab(tabs[nextIdx]!.id);
        break;
      }
      case "location.focus":
        addressOpen.set(true);
        break;
      case "commandPalette.open":
        commandPaletteOpen.set(true);
        break;
      case "history.open":
        historyOpen.set(true);
        break;
      case "find.open":
        findOpen.set(true);
        break;
      case "browser.copyUrl":
        if (tab?.url) {
          nshPlatform.copyToClipboard(tab.url);
          flashNotice("URL copied");
        }
        break;
      case "browser.copyUrlMarkdown":
        if (tab?.url) {
          nshPlatform.copyToClipboard(`[${tab.title || tab.url}](${tab.url})`);
          flashNotice("Markdown link copied");
        }
        break;
      case "browser.captureShare":
        if (id && nshPlatform.capturePagePdf && nshPlatform.sharePagePdf) {
          run(
            nshPlatform
              .capturePagePdf(id)
              .then((path) => (path ? nshPlatform.sharePagePdf!(path) : undefined))
          );
        }
        break;
      case "compact.toggle":
        phoneDrawerOpen.set(false);
        prefs.update({ type: "toggleCompactMode" });
        break;
      case "sidebar.toggle":
        if (prefs.ui().compactMode || compact()) phoneDrawerOpen.set(!phoneDrawerOpen());
        else prefs.update({ type: "toggleSidebar" });
        break;
      case "toolbar.toggle":
        prefs.update({ type: "toggleToolbar" });
        break;
      case "space.manage":
        spacesOpen.set(true);
        break;
      case "favorites.toggle":
        if (tab && !tab.private) run(nshController.setFavorite(tab.id, !tab.favorite));
        break;
      case "pins.toggle":
        if (tab && !tab.private) run(nshController.setPinned(tab.id, !tab.pinned));
        break;
      case "tab.reset":
        if (tab?.homeUrl) run(nshController.reset(tab.id));
        break;
      case "tabs.clearUnpinned":
        for (const item of partitioned().open) closeTab(item.id);
        break;
      case "browser.readerMode":
        if (id && nshPlatform.setReaderMode) run(nshPlatform.setReaderMode(id, !workflows.readerState()[id]?.active));
        break;
      case "browser.split":
      case "browser.split.horizontal":
      case "browser.split.vertical": {
        const orientation = command === "browser.split.vertical" ? "vertical" : "horizontal";
        if (littleArcTabId()) splitPreview(orientation);
        else if (layout) split.set(command === "browser.split" ? null : { ...layout, orientation });
        else if (id) splitUrl(id, NEW_TAB_URL, orientation);
        break;
      }
      case "browser.split.grid": {
        if (!id || !snap || littleArcTabId()) break;
        const grid = gridLayoutFor([...favorites(), ...pinnedTabs(), ...partitioned().open, ...privateTabs()], snap.activeWorkspaceId, id, windowTabs());
        if (grid) showSplit(grid, id);
        break;
      }
      case "browser.split.close":
        split.set(null);
        break;
      case "browser.splitGroup.save":
      case "browser.splitGroup.manage":
        groupEditor.set(command === "browser.splitGroup.save" ? "save" : "manage");
        break;
      case "browser.focusPane.1":
      case "browser.focusPane.2":
        if (layout) selectTab(command.endsWith("1") ? layout.first : layout.second);
        break;
      case "browser.zoomIn":
        if (id) nshPlatform.zoom(id, "in");
        break;
      case "browser.zoomOut":
        if (id) nshPlatform.zoom(id, "out");
        break;
      case "browser.zoomReset":
        if (id) nshPlatform.zoom(id, "reset");
        break;
      case "browser.back":
        if (id) BrowserSurfaceCommands.goBack(surfaceRefs.get(id));
        break;
      case "browser.forward":
        if (id) BrowserSurfaceCommands.goForward(surfaceRefs.get(id));
        break;
      case "browser.reload":
        if (id) BrowserSurfaceCommands.reload(surfaceRefs.get(id));
        break;
      case "space.next":
      case "space.prev": {
        if (!snap || snap.workspaces.length < 2) break;
        const idx = snap.workspaces.findIndex((w) => w.id === snap.activeWorkspaceId);
        if (idx < 0) break;
        const nextIdx =
          command === "space.next"
            ? (idx + 1) % snap.workspaces.length
            : (idx - 1 + snap.workspaces.length) % snap.workspaces.length;
        run(nshController.activateWorkspace(snap.workspaces[nextIdx]!.id));
        break;
      }
      case "settings.open":
        settingsOpen.set(true);
        break;
      case "window.new":
        run(openWindow(id));
        break;
      default:
        break;
    }
  };

  for (const id of productCommandIds) registry.register(id, () => executeCommand(id));

  if (isDesktop) {
    effect(() => {
      const bindings = snapshot()?.keyBindings ?? [];
      Menu.setApplicationMenu(desktopMenu(registry, prefs.language(), bindings));
      cleanup(() => Menu.setApplicationMenu(null));
    });
  }

  const compact = computed(() => windowSize().width < COMPACT_WIDTH_THRESHOLD);
  const tierSizes = computed(() => (compact() ? phoneSize : size));

  const sidebarWidth = computed(() =>
    sidebarSizing(
      prefs.ui().sidebarWidth,
      windowSize().width,
      liveSplit()?.orientation === "horizontal"
    ).width
  );

  const framePadding = computed(() => {
    const px = prefs.ui().framePx;
    const ratio = Math.max(1, pixelRatio());
    if (compact()) return { left: 0, right: 0, top: 0, bottom: 0 };
    return {
      left: Math.round(px.left / ratio),
      right: Math.round(px.right / ratio),
      top: Math.round(px.top / ratio),
      bottom: Math.round(px.bottom / ratio),
    };
  });

  const spaceBookmarks = computed(() => {
    const wsId = activeWorkspace()?.id;
    return wsId ? libraryItemsForSpace(snapshot()?.bookmarks ?? [], wsId) : [];
  });
  const spaceFolders = computed(() => {
    const wsId = activeWorkspace()?.id;
    return wsId ? libraryItemsForSpace(snapshot()?.bookmarkFolders ?? [], wsId) : [];
  });
  const spaceSplitGroups = computed(() => {
    const wsId = activeWorkspace()?.id;
    return wsId ? libraryItemsForSpace(snapshot()?.splitGroups ?? [], wsId) : [];
  });

  return (
    <I18nProvider language={prefs.language}>
      <ThemeScope theme={prefs.theme} sizes={tierSizes}>
        <MainShell
          snapshot={snapshot()}
          activeWorkspace={activeWorkspace()}
          activeTab={activeTab()}
          activeTabId={activeTabId()}
          activeNav={activeTabId() ? navMap()[activeTabId()!] ?? null : null}
          navMap={navMap()}
          themeColors={prefs.theme()}
          favorites={favorites()}
          pinnedTabs={pinnedTabs()}
          ordinaryTabs={partitioned().open}
          archivedTabs={partitioned().archived}
          privateTabs={privateTabs()}
          bookmarks={spaceBookmarks()}
          folders={spaceFolders()}
          splitGroups={spaceSplitGroups()}
          split={liveSplit()}
          focusedPaneId={focusedPaneId()}
          littleArcTab={
            littleArcTabId()
              ? snapshot()?.tabs.find((t) => t.id === littleArcTabId()) ?? null
              : null
          }
          compact={compact()}
          sidebarCollapsed={prefs.ui().sidebarCollapsed}
          sidebarWidth={sidebarWidth()}
          framePadding={framePadding()}
          keyboardInset={inputViewport().insetBottom}
          ui={prefs.ui()}
          hydrated={prefs.hydrated()}
          workflows={workflows}
          consent={consent}
          extensions={extensions}
          pip={pip}
          sync={sync}
          registry={registry}
          historyEntries={historyEntries()}
          notice={notice()}
          errorBanner={errorBanner()}
          onClearError={() => errorBanner.set(null)}
          addressOpen={addressOpen()}
          findOpen={findOpen()}
          tabOverviewOpen={tabOverviewOpen()}
          spacesOpen={spacesOpen()}
          historyOpen={historyOpen()}
          bookmarksOpen={bookmarksOpen()}
          commandPaletteOpen={commandPaletteOpen()}
          settingsOpen={settingsOpen()}
          boostsOpen={boostsOpen()}
          keyboardOpen={keyboardOpen()}
          phoneDrawerOpen={phoneDrawerOpen()}
          menuTab={menuTab()}
          onOpenAddress={() => addressOpen.set(true)}
          onCloseAddress={() => addressOpen.set(false)}
          onOpenFind={() => findOpen.set(true)}
          onCloseFind={() => findOpen.set(false)}
          onOpenTabOverview={() => tabOverviewOpen.set(true)}
          onCloseTabOverview={() => tabOverviewOpen.set(false)}
          onOpenSpaces={() => spacesOpen.set(true)}
          onCloseSpaces={() => spacesOpen.set(false)}
          onOpenHistory={() => historyOpen.set(true)}
          onCloseHistory={() => historyOpen.set(false)}
          onOpenBookmarks={() => bookmarksOpen.set(true)}
          onCloseBookmarks={() => bookmarksOpen.set(false)}
          onOpenCommands={() => commandPaletteOpen.set(true)}
          onCloseCommands={() => commandPaletteOpen.set(false)}
          onOpenSettings={() => settingsOpen.set(true)}
          onCloseSettings={() => settingsOpen.set(false)}
          onOpenBoosts={() => boostsOpen.set(true)}
          onCloseBoosts={() => boostsOpen.set(false)}
          onOpenKeyboard={() => keyboardOpen.set(true)}
          onCloseKeyboard={() => keyboardOpen.set(false)}
          onSetPhoneDrawer={(v) => phoneDrawerOpen.set(v)}
          onSetMenuTab={(tab) => menuTab.set(tab)}
          onUpdateUi={(a) => prefs.update(a)}
          onNavigateUrl={navigateActiveTo}
          onNewTab={(priv) =>
            run(nshController.createTab(NEW_TAB_URL, undefined, priv ? { private: true } : undefined))
          }
          onSelectTab={selectTab}
          onCloseTab={closeTab}
          onOpenBookmark={(bookmarkId) =>
            run(nshController.openBookmark(bookmarkId))
          }
          onOpenSplitGroup={openSplitGroup}
          onPreview={openPreview}
          previewSource={previewSource()}
          onSplitPreview={() => splitPreview()}
          onSplitWithUrl={splitUrl}
          onOpenWindow={id => run(openWindow(id))}
          onShowSplit={showSplit}
          onSplitWithTab={(second, orientation) => {
            const first = activeTabId();
            if (first) showSplit({ first, second, orientation, ratio: 0.5 }, second);
          }}
          onResize={(cross, delta) => {
            const layout = liveSplit();
            if (!layout) return;
            const key = cross ? "crossRatio" : "ratio";
            split.set({ ...layout, [key]: clampSplitRatio((layout[key] ?? 0.5) + delta) });
          }}
          onDetach={(id) => {
            const layout = liveSplit();
            if (!layout) return;
            const next = detachGridPane(layout, id);
            if (next) showSplit(next, next.first);
            else { split.set(null); selectTab(id); }
          }}
          onRenameTab={(tab) => renameTab.set(tab)}
          onCloseSplit={() => split.set(null)}
          onFocusPane={(id) => {
            if (previewPending || littleArcTabId() || !liveSplit() || id === activeTabId()) return;
            focusedPaneId.set(id);
            run(nshController.activate(id));
          }}
          onSurfaceRef={(id, ref) => {
            if (ref) surfaceRefs.set(id, ref);
            else surfaceRefs.delete(id);
          }}
          onSurfaceNavigation={handleSurfaceNavigation}
          onBack={() => {
            const id = activeTabId();
            if (id) BrowserSurfaceCommands.goBack(surfaceRefs.get(id));
          }}
          onForward={() => {
            const id = activeTabId();
            if (id) BrowserSurfaceCommands.goForward(surfaceRefs.get(id));
          }}
          onReload={() => {
            const id = activeTabId();
            if (!id) return;
            if (workflows.progress()[id]?.loading ?? navMap()[id]?.loading) {
              BrowserSurfaceCommands.stop(surfaceRefs.get(id));
            } else {
              BrowserSurfaceCommands.reload(surfaceRefs.get(id));
            }
          }}
          onToggleReader={() => registry.execute("browser.readerMode")}
          onClearUnpinned={() => registry.execute("tabs.clearUnpinned")}
          onDismissLittleArc={dismissLittleArc}
          onPromoteLittleArc={promoteLittleArc}
          onExecuteCommand={(id) => registry.execute(id)}
          onNotice={flashNotice}
          onError={reportError}
          run={run}
        />
        <GroupEditor mode={groupEditor()} groups={spaceSplitGroups()} layout={liveSplit()}
          workspaceId={snapshot()?.activeWorkspaceId ?? ""} privateTab={!!activeTab()?.private}
          onOpen={openSplitGroup} onClose={() => groupEditor.set(null)} onError={reportError} />
        <TabNameEditor tab={renameTab()} onClose={() => renameTab.set(null)} onError={reportError} />
      </ThemeScope>
    </I18nProvider>
  );
}

interface MainShellProps {
  snapshot: Snapshot | null;
  activeWorkspace: Snapshot["workspaces"][number] | null;
  activeTab: Tab | null;
  activeTabId: string | null;
  activeNav: Navigation | null;
  navMap: Record<string, Navigation>;
  themeColors: ReturnType<typeof createBrowserPreferences>["theme"] extends () => infer R ? R : never;
  favorites: readonly Tab[];
  pinnedTabs: readonly Tab[];
  ordinaryTabs: readonly Tab[];
  archivedTabs: readonly Tab[];
  privateTabs: readonly Tab[];
  bookmarks: readonly NonNullable<Snapshot["bookmarks"]>[number][];
  folders: readonly NonNullable<Snapshot["bookmarkFolders"]>[number][];
  splitGroups: readonly SplitGroup[];
  split: SplitLayout | null;
  focusedPaneId: string | null;
  littleArcTab: Tab | null;
  compact: boolean;
  sidebarCollapsed: boolean;
  sidebarWidth: number;
  framePadding: { left: number; right: number; top: number; bottom: number };
  keyboardInset: number;
  ui: ReturnType<typeof createBrowserPreferences>["ui"] extends () => infer R ? R : never;
  hydrated: boolean;
  workflows: ReturnType<typeof createBrowserWorkflows>;
  consent: ReturnType<typeof createConsentPermissions>;
  extensions: ReturnType<typeof createBrowserExtensions>;
  pip: ReturnType<typeof createPictureInPicture>;
  sync: ReturnType<typeof createFirefoxSync>;
  registry: CommandRegistry;
  historyEntries: readonly HistoryEntry[];
  notice: string | null;
  errorBanner: string | null;
  onClearError: () => void;
  addressOpen: boolean;
  findOpen: boolean;
  tabOverviewOpen: boolean;
  spacesOpen: boolean;
  historyOpen: boolean;
  bookmarksOpen: boolean;
  commandPaletteOpen: boolean;
  settingsOpen: boolean;
  boostsOpen: boolean;
  keyboardOpen: boolean;
  phoneDrawerOpen: boolean;
  menuTab: Tab | null;
  onOpenAddress: () => void;
  onCloseAddress: () => void;
  onOpenFind: () => void;
  onCloseFind: () => void;
  onOpenTabOverview: () => void;
  onCloseTabOverview: () => void;
  onOpenSpaces: () => void;
  onCloseSpaces: () => void;
  onOpenHistory: () => void;
  onCloseHistory: () => void;
  onOpenBookmarks: () => void;
  onCloseBookmarks: () => void;
  onOpenCommands: () => void;
  onCloseCommands: () => void;
  onOpenSettings: () => void;
  onCloseSettings: () => void;
  onOpenBoosts: () => void;
  onCloseBoosts: () => void;
  onOpenKeyboard: () => void;
  onCloseKeyboard: () => void;
  onSetPhoneDrawer: (v: boolean) => void;
  onSetMenuTab: (tab: Tab | null) => void;
  onUpdateUi: ReturnType<typeof createBrowserPreferences>["update"];
  onNavigateUrl: (url: string) => void;
  onNewTab: (privateTab?: boolean) => void;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onOpenBookmark: (bookmarkId: string) => void;
  onOpenSplitGroup: (group: SplitGroup) => void;
  onSplitWithUrl: (tabId: string, url: string) => void;
  onPreview: (tabId: string, url: string) => void;
  previewSource: string | null;
  onSplitPreview: () => void;
  onResize: (cross: boolean, delta: number) => void;
  onDetach: (id: string) => void;
  onRenameTab: (tab: Tab) => void;
  onOpenWindow: (id: string) => void;
  onShowSplit: (layout: SplitLayout, focus: string) => void;
  onSplitWithTab: (tabId: string, orientation: "horizontal" | "vertical") => void;
  onCloseSplit: () => void;
  onFocusPane: (tabId: string) => void;
  onSurfaceRef: (tabId: string, ref: BrowserSurfaceRef | null) => void;
  onSurfaceNavigation: (ev: Navigation) => void;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onToggleReader: () => void;
  onClearUnpinned: () => void;
  onDismissLittleArc: () => void;
  onPromoteLittleArc: () => void;
  onExecuteCommand: (id: string) => void;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
  run: (promise: Promise<unknown>) => void;
}

function MainShell(props: MainShellProps) {
  const { t, language } = useI18n();

  const peek = signal(false);
  const autoHide = () => !props.compact && !!props.ui.compactMode;
  const activeUrl = () =>
    props.activeNav?.url ?? props.activeTab?.url ?? NEW_TAB_URL;
  const activeProgress = () =>
    props.activeTabId
      ? props.workflows.progress()[props.activeTabId] ?? { loading: !!props.activeNav?.loading, progress: 0 }
      : { loading: false, progress: 0 };
  const activeReader = () =>
    props.activeTabId ? props.workflows.readerState()[props.activeTabId] : undefined;

  let paneHost: ViewRef | undefined;
  const paneSize = signal({ width: 0, height: 0 });
  const dropTab = async (source: string, x: number, y: number) => {
    const target = props.activeTabId;
    const measurement = await paneHost?.measure();
    if (!target || !measurement || props.activeTabId !== target || props.littleArcTab) return;
    const zone = dropZoneAt({ x, y }, { ...measurement.pagePosition, ...measurement.bounds.size });
    if (!zone) return;
    const layout = commitSplitDrop(props.split, source, target, zone);
    if (layout) props.onShowSplit(layout, source);
  };
  const paneList = (): Tab[] => {
    const snap = props.snapshot;
    if (!snap) return [];
    const littleId = props.littleArcTab?.id;
    const background = props.activeTabId === littleId ? props.previewSource : props.activeTabId;
    const ids = props.split ? paneIds(props.split) : background ? [background] : [];
    return ids
      .filter((id) => id !== littleId)
      .map((id) => snap.tabs.find((t) => t.id === id))
      .filter((t): t is Tab => Boolean(t));
  };

  const mountedPanes = computed<Tab[]>((previous) => {
    const visible = paneList();
    if (!isDesktop || !previous) return visible;
    const tabs = new Map(props.snapshot?.tabs.map(tab => [tab.id, tab]));
    const excluded = new Set([...visible.map(tab => tab.id), ...desktopWindowTabs(), props.littleArcTab?.id]);
    const retained = previous.flatMap(({ id }) => {
      const tab = tabs.get(id);
      return tab && !tab.suspended && !tab.panel && !excluded.has(id) ? [tab] : [];
    });
    return [...visible, ...retained];
  });

  const panels = () => props.snapshot?.tabs.filter(tab => tab.panel && tab.workspaceId === props.activeWorkspace?.id && !tab.private) ?? [];
  const openPanel = (id: string | null) => props.onUpdateUi({ type: "setSidebarPanel", id });
  const reorder = (source: string, target: string) => {
    if (![source, target].every(id => props.ordinaryTabs.some(tab => tab.id === id))) return;
    const index = props.snapshot?.tabs.findIndex(tab => tab.id === target) ?? -1;
    if (index >= 0) props.run(nshController.moveTab(source, index));
  };
  const tabMenuItems = (): MenuItem[] => {
    const tab = props.menuTab;
    if (!tab) return [];
    const list: MenuItem[] = [];
    if (!tab.private) {
      list.push(
        {
          id: "fav",
          label: tab.favorite ? t("dialog.removeFavorite") : t("dialog.moveFavorite"),
          icon: "star",
          onPress: () => props.run(nshController.setFavorite(tab.id, !tab.favorite)),
        },
        {
          id: "pin",
          label: tab.pinned ? t("common.off") : t("dialog.pinTab"),
          icon: "pin",
          onPress: () => props.run(nshController.setPinned(tab.id, !tab.pinned)),
        }
      );
    }
    list.push({ id: "rename", label: t("chrome.renameTab"), onPress: () => props.onRenameTab(tab) });
    if (tab.homeUrl) list.push({ id: "reset", label: t("command.resetTab"), onPress: () => props.run(nshController.reset(tab.id)) });
    list.push({ id: "duplicate", label: t("chrome.duplicateTab"), onPress: () => props.run(nshController.createTab(tab.url, props.activeWorkspace?.id, { private: !!tab.private })) });
    if (!tab.private && /^https?:\/\//i.test(tab.url)) {
      if (isDesktop) list.push({ id: "firefox", label: t("firefox.open"), onPress: () => props.run(desktopHost().openFirefox(tab.id, "page")) });
      list.push({ id: "panel", label: t("chrome.addPanel"), onPress: () => props.run(nshController.createPanelTab(tab.url).then(openPanel)) });
    }
    if (!tab.private && !tab.favorite) {
      for (const folder of props.folders) list.push({ id: `pin-${folder.id}`, label: t("dialog.pinToFolder", { folder: folder.title }), onPress: () => props.run(nshController.pinToFolder(tab.id, folder.id)) });
      for (const ws of props.snapshot?.workspaces ?? []) {
        if (ws.id !== tab.workspaceId) list.push({ id: `move-${ws.id}`, label: `${t("chrome.selectionMove")} · ${ws.name}`, onPress: () => props.run(nshController.setTabWorkspace(tab.id, ws.id)) });
      }
    }
    if (tab.id === props.activeTabId) {
      if (!isDesktop) for (const [target, key] of [["ko", "chrome.translateKo"], ["en", "chrome.translateEn"], ["", "chrome.restoreOriginal"]] as const) {
        list.push({ id: `translate-${target}`, label: t(key), onPress: () => props.run(nshPlatform.translatePage(tab.id, target)) });
      }
      list.push({ id: "grid", label: t("command.grid"), onPress: () => props.onExecuteCommand("browser.split.grid") });
    }
    list.push(
      {
        id: "split-h",
        disabled: tab.id === props.activeTabId || !!tab.private !== !!props.activeTab?.private,
        label: t("content.split"),
        icon: "split",
        onPress: () => props.onSplitWithTab(tab.id, "horizontal"),
      },
      {
        id: "window",
        label: t("window.open"),
        icon: "window",
        onPress: () => props.onOpenWindow(tab.id),
      },
      {
        id: "close",
        label: t("chrome.closeTab"),
        icon: "close",
        destructive: true,
        dividerBefore: true,
        onPress: () => props.onCloseTab(tab.id),
      }
    );
    return list;
  };

  return (
    <View
      testID="yeoyu-root"
      class={isDesktop ? "bg-chrome" : "flex-1 bg-chrome"}
      style={{
        ...(isDesktop ? windowSize() : {}),
        paddingTop: "env(safe-area-inset-top)",
        paddingBottom: "env(safe-area-inset-bottom)",
        paddingLeft: "env(safe-area-inset-left)",
        paddingRight: "env(safe-area-inset-right)",
      }}
    >
      <PaperSurface wash />

      {/* Main horizontal shell: sidebar (tablet) + content */}
      <View
        class="flex-1 flex-row"
        style={{
          paddingLeft: props.framePadding.left,
          paddingRight: props.framePadding.right,
          paddingTop: props.framePadding.top,
          paddingBottom: props.framePadding.bottom,
        }}
      >
        {/* Tablet sidebar (expanded or collapsed rail) */}
        <If when={!props.compact && !autoHide()}>
          <View
            style={{ width: props.sidebarCollapsed ? 48 : props.sidebarWidth }}
            class="h-full rounded-card overflow-hidden shrink-0"
          >
            <If
              when={!props.sidebarCollapsed}
              else={
                <SidebarRail
                  tabs={props.ordinaryTabs}
                  favorites={props.favorites}
                  activeTabId={props.activeTabId}
                  onExpand={() => props.onUpdateUi({ type: "toggleSidebar" })}
                  onNewTab={() => props.onNewTab(false)}
                  onSelectTab={props.onSelectTab}
                  onOpenSettings={props.onOpenSettings}
                />
              }
            >
              <SidebarExpanded
                rowHeight={size.tabRow}
                onReorder={reorder}
                onDropTab={dropTab}
                toolbar={props.ui.toolbarHidden ? [] : props.ui.toolbar}
                panels={panels()}
                panelId={props.ui.sidebarPanelId}
                onPanel={openPanel}
                onRemovePanel={id => props.run(nshController.close(id))}
                onPanelNavigation={props.onSurfaceNavigation}
                onSplit={() => props.onExecuteCommand("browser.split")}
                workspace={props.activeWorkspace}
                workspaces={props.snapshot?.workspaces ?? []}
                favorites={props.favorites}
                pinnedTabs={props.pinnedTabs}
                ordinaryTabs={props.ordinaryTabs}
                archivedTabs={props.archivedTabs}
                privateTabs={props.privateTabs}
                bookmarks={props.bookmarks}
                folders={props.folders}
                splitGroups={props.splitGroups}
                activeTabId={props.activeTabId}
                activeUrl={activeUrl()}
                activeLoading={activeProgress().loading}
                activePrivate={Boolean(props.activeTab?.private)}
                canGoBack={Boolean(props.activeNav?.canGoBack)}
                canGoForward={Boolean(props.activeNav?.canGoForward)}
                onToggleSidebar={() => props.onUpdateUi({ type: "toggleSidebar" })}
                onBack={props.onBack}
                onForward={props.onForward}
                onReload={props.onReload}
                onOpenAddress={props.onOpenAddress}
                onNewTab={props.onNewTab}
                onSelectTab={props.onSelectTab}
                onCloseTab={props.onCloseTab}
                onTabMenu={(tab) => props.onSetMenuTab(tab)}
                onOpenBookmark={props.onOpenBookmark}
                onOpenSplitGroup={props.onOpenSplitGroup}
                onSelectWorkspace={(id) => props.run(nshController.activateWorkspace(id))}
                onOpenSpaces={props.onOpenSpaces}
                onOpenTabOverview={props.onOpenTabOverview}
                onOpenSettings={props.onOpenSettings}
                onClearUnpinned={props.onClearUnpinned}
              />
            </If>
          </View>
        </If>

        {/* Browser Content Card */}
        <View
          class={`flex-1 bg-surface overflow-hidden flex-col ${props.compact ? "" : "ml-1 rounded-card border border-hairline"}`}
        >
          {/* Top toolbar (shown when sidebar is collapsed or on compact-top layout) */}
          <If when={!autoHide() && !props.ui.toolbarHidden && (props.sidebarCollapsed || (props.compact && props.ui.phoneChromeLayout === "top"))}>
            <View class="h-(--spacing-toolbar) px-3 gap-1.5 flex-row items-center border-b border-hairline bg-surface-elevated">
              <If when={props.compact}>
                <IconButton
                  label={t("appearance.sidebar")}
                  icon="sidebar"
                  onPress={() => props.onSetPhoneDrawer(true)}
                />
              </If>
              <Each of={props.ui.toolbar.filter(item => item.visible)} key={item => item.id}>
                {item => (
                  <If when={item().id}>
                    {id => {
                      switch (id()) {
                        case "back": return <IconButton label={t("common.back")} icon="back" disabled={!props.activeNav?.canGoBack} onPress={props.onBack} />;
                        case "forward": return <IconButton label={t("chrome.forward")} icon="forward" disabled={!props.activeNav?.canGoForward} onPress={props.onForward} />;
                        case "reload": return <IconButton label={t("chrome.reload")} icon="reload" onPress={props.onReload} />;
                        case "split": return <IconButton label={t("content.split")} icon="split" active={Boolean(props.split)} onPress={() => props.onExecuteCommand("browser.split")} />;
                        case "extensions": return <ExtensionActionsBar extensions={props.extensions.state().extensions} onOpenAction={id => void props.extensions.openAction(id)} />;
                        case "address": return <AddressTrigger compact url={activeUrl()} loading={activeProgress().loading}
                          privateTab={Boolean(props.activeTab?.private)} security={props.activeTabId ? props.workflows.security()[props.activeTabId] : undefined}
                          readerActive={activeReader()?.active} readerEligible={activeReader()?.readerable} onPress={props.onOpenAddress}
                          onReload={props.onReload} onToggleReader={props.onToggleReader} />;
                      }
                    }}
                  </If>
                )}
              </Each>
              <IconButton
                label={t("find.inPage")}
                icon="search"
                onPress={props.onOpenFind}
              />
              <IconButton
                label={t("chrome.settings")}
                icon="settings"
                onPress={props.onOpenSettings}
              />
            </View>
          </If>

          <LoadBar
            loading={activeProgress().loading}
            progress={activeProgress().progress}
          />

          {/* Error banner */}
          <If when={props.errorBanner}>
            {(msg) => (
              <View class="px-3 py-2 bg-error-bg flex-row items-center gap-2">
                <Text class="flex-1 text-body text-error-ink">{msg()}</Text>
                <IconButton
                  label={t("common.close")}
                  icon="close"
                  size={26}
                  iconSize={13}
                  onPress={props.onClearError}
                />
              </View>
            )}
          </If>

          <If when={props.split}>
            <View testID="split-controls" class="flex-row items-center gap-1 px-2 bg-sunken">
              <UiButton label="−" onPress={() => props.onResize(false, -0.05)} />
              <Text class="text-small text-ink">{Math.round((props.split?.ratio ?? 0.5) * 100)}%</Text>
              <UiButton label="+" onPress={() => props.onResize(false, 0.05)} />
              <If when={props.split?.gridTail?.length}>
                <UiButton label="↕ −" onPress={() => props.onResize(true, -0.05)} />
                <UiButton label="↕ +" onPress={() => props.onResize(true, 0.05)} />
              </If>
              <View class="flex-1" />
              <UiButton label={t("common.save")} onPress={() => props.onExecuteCommand("browser.splitGroup.save")} />
              <UiButton label={t("chrome.unsplitButton")} onPress={props.onCloseSplit} />
            </View>
          </If>
          <View
            ref={node => { paneHost = node; }}
            onLayout={({ bounds }) => paneSize.set(bounds.size)}
            class={`flex-1 bg-canvas relative ${props.split?.orientation === "vertical" ? "flex-col" : "flex-row"}`}
          >
            <Each of={mountedPanes()} key={(tab) => tab.id}>
              {(tab, index) => {
                const visible = () => !isDesktop || index() < paneList().length;
                const isFocused = () => visible() && props.activeTabId === tab().id;
                const isNewTab = () => !tab().url || tab().url === NEW_TAB_URL;
                const tabErr = () => props.workflows.loadErrors()[tab().id];
                return (
                  <View
                    testID={`pane-${index()}`}
                    style={visible() ? paneStyle(props.split, index()) : { display: "none" }}
                    class={`bg-surface overflow-hidden flex-col border ${props.split ? (isFocused() ? "border-pane-focus" : "border-hairline") : "border-transparent"}`}
                  >
                    <If when={visible() && Boolean(props.split)}>
                      <View
                        role="button"
                        onPress={() => props.onFocusPane(tab().id)}
                        class={`h-[32px] px-2.5 flex-row items-center gap-2 border-b border-hairline ${isFocused() ? "bg-sunken-strong" : "bg-sunken"}`}
                      >
                        <Text class="flex-1 text-small font-semibold text-ink-muted truncate">
                          {tab().customTitle || tab().title || tab().url}
                        </Text>
                        <IconButton testID={`detach-${index()}`} label={t("chrome.detachGridPane")} icon="split" size={24}
                          onPress={() => props.onDetach(tab().id)} />
                        <IconButton
                          label={t("common.close")}
                          icon="close"
                          size={24}
                          iconSize={12}
                          onPress={() => props.onCloseTab(tab().id)}
                        />
                      </View>
                    </If>

                    <View class="flex-1 relative">
                      <If when={props.workflows.ready()}>
                        <BrowserSurface
                          ref={(node) => props.onSurfaceRef(tab().id, node)}
                          tabId={tab().id}
                          initialUrl={tab().url || NEW_TAB_URL}
                          privateTab={!!tab().private} workspaceId={tab().favorite ? props.activeWorkspace?.id : tab().workspaceId}
                          active={isFocused()}
                          canEdgeBack={Boolean(props.navMap[tab().id]?.canGoBack)}
                          canEdgeForward={Boolean(props.navMap[tab().id]?.canGoForward)}
                          refreshAccentColor={props.themeColors.accentStrong}
                          refreshSurfaceColor={props.themeColors.surfaceElevated}
                          onNavigation={props.onSurfaceNavigation}
                          onFocused={() => { if (visible()) props.onFocusPane(tab().id); }}
                          onEdgeNavigate={({ direction }) => {
                            if (direction === "back") props.onBack();
                            else if (direction === "forward") props.onForward();
                          }}
                          class="flex-1"
                        />
                      </If>

                      <If when={isNewTab()}>
                        <NewTabPage
                          shortcuts={props.ui.newTabShortcuts}
                          onNavigate={props.onNavigateUrl}
                          onOpenAddress={props.onOpenAddress}
                          onChangeShortcuts={(shortcuts) =>
                            props.onUpdateUi({ type: "setNewTabShortcuts", shortcuts })
                          }
                        />
                      </If>

                      <If when={tabErr()}>
                        {(err) => (
                          <View class="absolute inset-0 bg-surface items-center justify-center p-6 gap-3">
                            <Text class="text-title font-bold text-ink">Page failed to load</Text>
                            <Text class="text-body text-ink-muted">
                              {err().message ||
                                err().url ||
                                (err().code != null
                                  ? `Error ${err().code} · ${tab().url}`
                                  : tab().url)}
                            </Text>
                            <UiButton
                              label={t("common.retry")}
                              variant="primary"
                              onPress={() => {
                                props.workflows.clearLoadError(tab().id);
                                props.run(nshPlatform.retryTab(tab().id));
                              }}
                            />
                          </View>
                        )}
                      </If>
                    </View>
                  </View>
                );
              }}
            </Each>

            <If when={props.split}>
              {layout => (
                <>
                  <SplitDivider layout={layout()} size={paneSize()} onResize={props.onResize} />
                  <If when={layout().gridTail?.length}>
                    <SplitDivider cross layout={layout()} size={paneSize()} onResize={props.onResize} />
                  </If>
                </>
              )}
            </If>

            {/* Little Arc floating card */}
            <If when={props.littleArcTab}>
              {(laTab) => (
                <View class="absolute inset-4 z-20 rounded-dialog border border-card-border shadow-dialog bg-surface overflow-hidden flex-col">
                  <View class="h-[44px] px-3 flex-row items-center gap-2 bg-surface-elevated border-b border-hairline">
                    <Text class="flex-1 text-body font-semibold text-ink truncate">
                      {laTab().title || laTab().url}
                    </Text>
                    <If when={props.previewSource}>
                      <UiButton testID="preview-split" label={t("chrome.split")} onPress={props.onSplitPreview} />
                    </If>
                    <UiButton
                      label={t("littleArc.promote")}
                      variant="primary"
                      onPress={props.onPromoteLittleArc}
                    />
                    <IconButton
                      label={t("littleArc.close")}
                      icon="close"
                      onPress={props.onDismissLittleArc}
                    />
                  </View>
                  <If when={props.workflows.ready()}>
                    <BrowserSurface
                      tabId={laTab().id}
                      initialUrl={laTab().url}
                      privateTab={!!laTab().private} workspaceId={props.activeWorkspace?.id}
                      active
                      canEdgeBack={Boolean(props.navMap[laTab().id]?.canGoBack)}
                      canEdgeForward={Boolean(props.navMap[laTab().id]?.canGoForward)}
                      refreshAccentColor={props.themeColors.accentStrong}
                      refreshSurfaceColor={props.themeColors.surfaceElevated}
                      onNavigation={props.onSurfaceNavigation}
                      onEdgeNavigate={({ direction }) => {
                        if (direction === "back") props.onBack();
                        else if (direction === "forward") props.onForward();
                      }}
                      class="flex-1"
                    />
                  </If>
                </View>
              )}
            </If>

            <If when={!autoHide() && props.ui.toolbarHidden && !props.littleArcTab}>
              <View class={`absolute right-2 z-10 flex-row items-center gap-1 rounded-control bg-surface-elevated border border-hairline ${props.compact && props.ui.phoneChromeLayout !== "top" ? "bottom-2" : "top-2"}`}
                onMouseEnter={() => peek.set(true)} onMouseLeave={() => peek.set(false)}>
                <If when={peek()}>
                  <Each of={peekToolbar(props.ui.toolbar)} key={control => control}>
                    {control => control() === "back"
                      ? <IconButton label={t("common.back")} icon="back" disabled={!props.activeNav?.canGoBack} onPress={props.onBack} />
                      : <View class="w-[180px]"><AddressTrigger url={activeUrl()} loading={activeProgress().loading} privateTab={!!props.activeTab?.private} onPress={props.onOpenAddress} onReload={props.onReload} /></View>}
                  </Each>
                </If>
                <IconButton testID="restore-toolbar" label={t("command.toolbar")} icon="sidebar" onPress={() => {
                  peek.set(false);
                  props.onExecuteCommand("toolbar.toggle");
                }} />
              </View>
            </If>
            <FindBar
              open={props.findOpen}
              tabId={props.activeTabId}
              result={props.workflows.findResult()}
              onClose={props.onCloseFind}
            />
          </View>

          {/* Compact phone bottom bar */}
          <If when={!props.ui.toolbarHidden && props.compact && props.ui.phoneChromeLayout !== "top"}>
            <PhoneBottomBar
              url={activeUrl()}
              loading={activeProgress().loading}
              canGoBack={Boolean(props.activeNav?.canGoBack)}
              canGoForward={Boolean(props.activeNav?.canGoForward)}
              privateTab={Boolean(props.activeTab?.private)}
              tabCount={props.ordinaryTabs.length + props.pinnedTabs.length + props.privateTabs.length}
              onBack={props.onBack}
              onForward={props.onForward}
              onAddressPress={props.onOpenAddress}
              onReload={props.onReload}
              onOpenTabs={props.onOpenTabOverview}
              onOpenSidebar={() => props.onSetPhoneDrawer(true)}
            />
          </If>
        </View>
      </View>

      <If when={autoHide() && !props.phoneDrawerOpen && !props.littleArcTab}>
        <View class="absolute left-0 top-0 bottom-0 w-[6px] z-20" onMouseEnter={() => props.onSetPhoneDrawer(true)} />
        <View class="absolute left-0 top-[50%] rounded-control bg-chrome z-20">
          <IconButton testID="compact-reveal" icon="sidebar" label={t("chrome.expandSidebar")}
            onPress={() => props.onSetPhoneDrawer(true)} />
        </View>
      </If>
      <If when={(props.compact || autoHide()) && props.phoneDrawerOpen}>
        <View class="absolute inset-0 z-40 flex-row bg-scrim">
          <View
            class="w-[82%] max-w-[320px] h-full bg-chrome shadow-dialog"
            style={{
              paddingTop: "env(safe-area-inset-top)",
              paddingBottom: "env(safe-area-inset-bottom)",
              paddingLeft: "env(safe-area-inset-left)",
            }}
          >
            <SidebarExpanded
              rowHeight={phoneSize.tabRow}
              onReorder={reorder}
              toolbar={props.ui.toolbar}
              panels={panels()}
              panelId={props.ui.sidebarPanelId}
              onPanel={openPanel}
              onRemovePanel={id => props.run(nshController.close(id))}
              onPanelNavigation={props.onSurfaceNavigation}
              onSplit={() => { props.onSetPhoneDrawer(false); props.onExecuteCommand("browser.split"); }}
              workspace={props.activeWorkspace}
              workspaces={props.snapshot?.workspaces ?? []}
              favorites={props.favorites}
              pinnedTabs={props.pinnedTabs}
              ordinaryTabs={props.ordinaryTabs}
              archivedTabs={props.archivedTabs}
              privateTabs={props.privateTabs}
              bookmarks={props.bookmarks}
              folders={props.folders}
              splitGroups={props.splitGroups}
              activeTabId={props.activeTabId}
              activeUrl={activeUrl()}
              activeLoading={activeProgress().loading}
              activePrivate={Boolean(props.activeTab?.private)}
              canGoBack={Boolean(props.activeNav?.canGoBack)}
              canGoForward={Boolean(props.activeNav?.canGoForward)}
              onToggleSidebar={() => props.onSetPhoneDrawer(false)}
              onBack={props.onBack}
              onForward={props.onForward}
              onReload={props.onReload}
              onOpenAddress={() => {
                props.onSetPhoneDrawer(false);
                props.onOpenAddress();
              }}
              onNewTab={(p) => {
                props.onSetPhoneDrawer(false);
                props.onNewTab(p);
              }}
              onSelectTab={props.onSelectTab}
              onCloseTab={props.onCloseTab}
              onTabMenu={(tab) => props.onSetMenuTab(tab)}
              onOpenBookmark={(id) => {
                props.onSetPhoneDrawer(false);
                props.onOpenBookmark(id);
              }}
              onOpenSplitGroup={(g) => {
                props.onSetPhoneDrawer(false);
                props.onOpenSplitGroup(g);
              }}
              onSelectWorkspace={(id) => props.run(nshController.activateWorkspace(id))}
              onOpenSpaces={() => {
                props.onSetPhoneDrawer(false);
                props.onOpenSpaces();
              }}
              onOpenTabOverview={() => {
                props.onSetPhoneDrawer(false);
                props.onOpenTabOverview();
              }}
              onOpenSettings={() => {
                props.onSetPhoneDrawer(false);
                props.onOpenSettings();
              }}
              onClearUnpinned={props.onClearUnpinned}
            />
          </View>
          <View
            role="button"
            onPress={() => props.onSetPhoneDrawer(false)}
            class="flex-1"
          />
        </View>
      </If>

      {/* Floating toast notice */}
      <If when={props.notice}>
        {(msg) => (
          <View
            style={{ bottom: Math.max(24, props.keyboardInset + 16) }}
            class="absolute self-center z-50 px-4 py-2 rounded-full bg-notice-bg shadow-mini"
          >
            <Text class="text-body font-medium text-notice-ink">{msg()}</Text>
          </View>
        )}
      </If>

      {/* Modals & Menus */}
      <AddressBox
        open={props.addressOpen}
        initialValue={activeUrl()}
        searchEngine={props.ui.searchEngine}
        siteSearches={props.ui.siteSearches}
        remoteSuggestions={props.ui.remoteSuggestions}
        activeTab={props.activeTab ? { id: props.activeTab.id, private: props.activeTab.private } : null}
        sources={() => ({
          favorites: [...props.favorites],
          bookmarks: [...props.bookmarks],
          tabs: [...props.pinnedTabs, ...props.ordinaryTabs, ...props.privateTabs],
          history: [...props.historyEntries],
        })}
        onSubmitUrl={props.onNavigateUrl}
        onSelectTab={props.onSelectTab}
        onClose={props.onCloseAddress}
      />

      <TabOverview
        open={props.tabOverviewOpen}
        tabs={[...props.favorites, ...props.pinnedTabs, ...props.ordinaryTabs, ...props.privateTabs]}
        archivedTabs={props.archivedTabs}
        activeTabId={props.activeTabId}
        viewMode={props.ui.tabView}
        workspaces={props.snapshot?.workspaces ?? []}
        onMoveTabs={(ids, workspaceId) => props.run((async () => {
          for (const id of ids) await nshController.setTabWorkspace(id, workspaceId);
        })())}
        onSetViewMode={(view) => props.onUpdateUi({ type: "setTabView", view })}
        onSelectTab={props.onSelectTab}
        onCloseTab={props.onCloseTab}
        onNewTab={() => props.onNewTab(false)}
        onClose={props.onCloseTabOverview}
      />

      <SpaceSwitcherDialog
        open={props.spacesOpen}
        workspaces={props.snapshot?.workspaces ?? []}
        activeWorkspaceId={props.activeWorkspace?.id ?? ""}
        spacePalettes={props.ui.spacePalettes}
        onSelect={(id) => props.run(nshController.activateWorkspace(id))}
        onCreate={(name) => props.run(nshController.workspace(name))}
        onRename={(id, name) => props.run(nshController.renameWorkspace(id, name))}
        onReorder={(id, index) => props.run(nshController.moveWorkspace(id, index))}
        onRemove={(id) => props.run(nshController.removeWorkspace(id))}
        onSetPalette={(id, palette) => props.onUpdateUi({ type: "setSpacePalette", id, palette })}
        onClose={props.onCloseSpaces}
      />

      <HistoryDialog
        open={props.historyOpen}
        entries={props.historyEntries}
        onOpenUrl={props.onNavigateUrl}
        onClearAll={() => void history.clear()}
        onClose={props.onCloseHistory}
      />

      <BookmarksDialog
        open={props.bookmarksOpen}
        bookmarks={props.bookmarks}
        folders={props.folders}
        currentTab={props.activeTab}
        onCreateBookmark={(title, url, folderId) =>
          props.run(nshController.bookmarkCreate(title, url, folderId))
        }
        onUpdateBookmark={(id, title, url) =>
          props.run(nshController.bookmarkUpdate(id, title, url))
        }
        onRemoveBookmark={(id) => props.run(nshController.bookmarkRemove(id))}
        onCreateFolder={(title, parent) =>
          props.run(nshController.bookmarkFolderCreate(title, parent))
        }
        onRemoveFolder={(id) => props.run(nshController.bookmarkFolderRemove(id))}
        onRenameFolder={(id, title) => props.run(nshController.bookmarkFolderRename(id, title))}
        onMoveFolder={(id, parent) => props.run(nshController.bookmarkFolderSetParent(id, parent))}
        onMoveBookmark={(id, parent) => props.run(nshController.bookmarkSetFolder(id, parent))}
        onOpenBookmark={props.onOpenBookmark}
        onClose={props.onCloseBookmarks}
      />

      <CommandPaletteDialog
        open={props.commandPaletteOpen}
        commands={props.registry.entries(language())}
        bindings={props.snapshot?.keyBindings ?? []}
        onExecute={props.onExecuteCommand}
        onClose={props.onCloseCommands}
      />

      <BoostsDialog
        open={props.boostsOpen}
        boosts={props.ui.boosts}
        onSave={(boosts) => props.onUpdateUi({ type: "setBoosts", boosts })}
        onClose={props.onCloseBoosts}
      />

      <KeyboardSettingsDialog
        open={props.keyboardOpen}
        bindings={props.snapshot?.keyBindings ?? []}
        commands={props.registry.entries(language())}
        onDefaults={() => props.run(nshController.defaultKeymap().then(bindings => nshController.keymap(bindings)))}
        onSave={(bindings) => props.run(nshController.keymap(bindings))}
        onClose={props.onCloseKeyboard}
      />

      <SettingsDialog
        open={props.settingsOpen}
        ui={props.ui}
        hydrated={props.hydrated}
        toolsConfig={props.workflows.config()}
        onSaveTools={props.workflows.saveConfig}
        activeTabId={props.activeTabId}
        activeUrl={activeUrl()}
        activePrivate={Boolean(props.activeTab?.private)}
        security={props.activeTabId ? props.workflows.security()[props.activeTabId] : undefined}
        siteRules={props.consent.rules()}
        androidPermissions={props.consent.androidStatus()}
        onRequestAndroidPermission={props.consent.requestAndroid}
        onOpenAndroidPermissionSettings={props.consent.openAndroidSettings}
        onDecideSitePermission={props.consent.decideSite}
        onRevokeSitePermission={props.consent.revokeSite}
        onClearAllPermissions={props.consent.clearAllSites}
        extensionsState={props.extensions.state()}
        extensionSearchResults={props.extensions.searchResults()}
        extensionSearching={props.extensions.searching()}
        onSearchExtensions={props.extensions.search}
        onInstallExtension={props.extensions.install}
        onModifyExtension={props.extensions.modify}
        onOpenExtensionOptions={props.extensions.openOptions}
        downloads={props.workflows.downloads()}
        onOpenDownload={(id) => props.run(nshPlatform.openDownload(id))}
        onCancelDownload={(id) => props.run(nshPlatform.cancelDownload(id))}
        syncAvailable={props.sync.available}
        syncState={props.sync.panelState()}
        onSyncConnect={props.sync.startConnect}
        onSyncCancel={props.sync.cancelConnect}
        onSyncNow={props.sync.syncNow}
        onSyncDisconnect={props.sync.disconnect}
        syncDisconnectFailed={props.sync.disconnectFailed()}
        onSyncRetryLoad={props.sync.retryLoad}
        pipState={props.pip.state()}
        onEnterPip={() => props.run(props.pip.enter())}
        onOpenPipSettings={() => props.run(props.pip.openSettings())}
        controller={nshController}
        onUpdateUi={props.onUpdateUi}
        onOpenHistory={props.onOpenHistory}
        onOpenBookmarks={props.onOpenBookmarks}
        onOpenBoosts={props.onOpenBoosts}
        onOpenCommands={props.onOpenCommands}
        onOpenKeyboard={props.onOpenKeyboard}
        onNotice={props.onNotice}
        onError={props.onError}
        onClose={props.onCloseSettings}
      />

      <ActionMenu
        open={Boolean(props.menuTab)}
        title={props.menuTab?.customTitle || props.menuTab?.title || props.menuTab?.url || ""}
        items={tabMenuItems()}
        onClose={() => props.onSetMenuTab(null)}
      />

      <BrowserContentMenu
        request={props.workflows.contextMenu()}
        onError={props.onError}
        onClose={props.workflows.closeContextMenu}
        onOpenNewTab={(id, url, priv) => {
          const source = splitSource(props.snapshot?.tabs ?? [], id);
          if (!source || (!source.favorite && source.workspaceId !== props.activeWorkspace?.id)) return;
          props.run(nshController.createTab(url, props.activeWorkspace?.id, { private: priv || !!source.private }));
        }}
        onOpenSplit={props.onSplitWithUrl}
        onPreview={props.onPreview}
        onDownload={(tabId, url) => props.run(nshPlatform.downloadUrl(tabId, url))}
      />

      <PermissionDialog
        prompt={props.consent.activePrompt()}
        onDecide={(allow, remember) => void props.consent.decidePrompt(allow, remember)}
      />
    </View>
  );
}
