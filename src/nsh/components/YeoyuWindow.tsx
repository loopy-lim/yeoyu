import { cleanup, computed, effect, Image, Scroll, signal, View, Text, windowSize } from "nsh";
import { Window } from "nsh/desktop";
import { claimDesktopTab, desktopWindowTabs, readerCommands } from "../desktopWindows";
import { nshController } from "@/app/lib/nshControllerRuntime";
import { paneIds, type SplitLayout } from "@/domains/workspaces/lib/splitLayout";
import { NEW_TAB_URL } from "@/domains/tabs/constants/tabDefaults";
import type { Snapshot } from "@/shared/core/types";
import {
  BrowserSurface,
  BrowserSurfaceCommands,
  isDesktop,
  type BrowserSurfaceRef,
  type Navigation,
} from "@/shared/platform/component/NshBrowserSurface";
import { onHostEvent } from "@/shared/platform/lib/nshHost";
import { nshPlatform } from "@/shared/platform/lib/nshPlatform";
import { createBrowserPreferences } from "../hooks/useBrowserPreferences";
import { createConsentPermissions } from "../hooks/useConsentPermissions";
import { I18nProvider, useI18n } from "../ui/i18n";
import { DialogCard, DialogHeader, IconButton, ModalOverlay, UiButton } from "../ui/primitives";
import { ThemeScope } from "../ui/theme";
import { AddressBox, AddressTrigger, FindBar, LoadBar } from "./navigation";
import { PermissionDialog } from "./dialogs";

export function YeoyuWindow(props: {
  windowId: string;
  initialTabId?: string | null;
  mainSplit?: SplitLayout | null;
  previewSource?: string | null;
}) {
  const snapshot = signal<Snapshot | null>(null);
  const tabId = signal<string | null>(props.initialTabId ?? null);
  const nav = signal<Navigation | null>(null);
  const progress = signal({ loading: false, progress: 0 });
  const addressOpen = signal(false);
  const findOpen = signal(false);
  const findResult = signal<{ tabId: string; current: number; total: number } | null>(null);
  let surfaceRef: BrowserSurfaceRef | undefined;

  const prefs = createBrowserPreferences({
    snapshot,
    textScale: () => 1,
  });
  const consent = createConsentPermissions();

  effect(() => {
    const unsub = nshController.subscribe(() => {
      snapshot.set(nshController.snapshot);
    });
    void nshController
      .initialize()
      .then(async () => {
        snapshot.set(nshController.snapshot);
        let target = props.initialTabId ?? null;
        if (!target) {
          const mission = await nshPlatform.windowMissionFor?.(props.windowId).catch(() => "");
          if (mission) target = mission;
        }
        if (!target) {
          const next = await nshController.createTab(NEW_TAB_URL);
          target = next.activeTabId ?? null;
        }
        if (target) {
          tabId.set(target);
          if (!isDesktop) await nshPlatform.bindWindowTabFor?.(props.windowId, target).catch(() => undefined);
        }
      })
      .catch(() => undefined);

    const subs = [
      onHostEvent<{ tabId?: string; loading?: boolean; progress?: number }>(
        "BrowserProgress",
        (ev) => {
          if (ev?.tabId && ev.tabId === tabId()) {
            progress.set({ loading: Boolean(ev.loading), progress: Number(ev.progress ?? 0) });
          }
        }
      ),
      onHostEvent<{ tabId?: string; current?: number; total?: number }>(
        "BrowserFindResult",
        (ev) => {
          if (ev?.tabId && ev.tabId === tabId()) {
            findResult.set({
              tabId: ev.tabId,
              current: Number(ev.current ?? 0),
              total: Number(ev.total ?? 0),
            });
          }
        }
      ),
      onHostEvent<{ tabId?: string }>("BrowserWindowPermissionDismiss", (ev) => {
        if (ev?.tabId === tabId() && consent.activePrompt()?.tabId === tabId()) {
          void consent.decidePrompt(false, false);
        }
      }),
    ];

    cleanup(() => {
      unsub();
      for (const s of subs) s.remove();
    });
  });

  const currentTab = computed(() => {
    const id = tabId();
    const snap = snapshot();
    if (!id || !snap) return null;
    return snap.tabs.find((t) => t.id === id) ?? null;
  });

  const closeWindow = () => {
    if (isDesktop) Window.get(props.windowId)?.close();
    else void nshPlatform.closeWindowFor?.(props.windowId);
  };
  effect(() => {
    if (isDesktop && snapshot() && (!currentTab() || currentTab()?.suspended || snapshot()?.activeTabId === tabId())) closeWindow();
  });
  if (isDesktop) {
    readerCommands.set(props.windowId, command => {
      switch (command) {
        case "location.focus": addressOpen.set(true); break;
        case "find.open": findOpen.set(true); break;
        case "browser.back": BrowserSurfaceCommands.goBack(surfaceRef); break;
        case "browser.forward": BrowserSurfaceCommands.goForward(surfaceRef); break;
        case "browser.reload": BrowserSurfaceCommands.reload(surfaceRef); break;
        case "tab.close": closeWindow(); break;
      }
    });
    cleanup(() => readerCommands.delete(props.windowId));
  }
  const activeUrl = computed(() => nav()?.url ?? currentTab()?.url ?? NEW_TAB_URL);
  const tabsOpen = signal(false);
  const switchFailed = signal(false);
  const switching = signal(false);
  const preview = signal<{ id: string; url: string; image: string; scope: string } | null>(null);
  const space = () => currentTab()?.favorite ? snapshot()?.activeWorkspaceId : currentTab()?.workspaceId;
  const scope = () => JSON.stringify([tabId(), space(), snapshot()?.workspaces.find(ws => ws.id === space())?.contextKey, !!currentTab()?.private]);
  const occupied = computed(() => new Set([
    snapshot()?.activeTabId, props.previewSource, ...desktopWindowTabs(),
    ...(props.mainSplit ? paneIds(props.mainSplit) : []),
  ]));
  const candidates = computed(() => snapshot()?.tabs.filter(tab => currentTab() && !tab.panel && !tab.suspended &&
    (!isDesktop || tab.id === tabId() || !occupied().has(tab.id)) &&
    !!tab.private === !!currentTab()?.private && (tab.favorite ? snapshot()?.activeWorkspaceId : tab.workspaceId) === space()) ?? []);
  const mirror = computed(() => {
    const value = preview();
    return value?.scope === scope() && candidates().some(tab => tab.id === value.id && tab.url === value.url) ? value.image : null;
  });
  let ticket = 0;
  const closeTabs = () => {
    if (switching()) return;
    ticket++;
    tabsOpen.set(false);
    switchFailed.set(false);
    preview.set(null);
  };
  const selectTab = async (id: string) => {
    const target = candidates().find(tab => tab.id === id);
    if (!target || switching() || !nshPlatform.bindWindowTabFor) return;
    if (id === tabId()) { closeTabs(); return; }
    const request = ++ticket;
    const source = scope();
    tabsOpen.set(true);
    switchFailed.set(false);
    preview.set(null);
    try {
      const image = isDesktop ? null : await nshPlatform.visibleWindowPreview?.(props.windowId, id);
      if (request !== ticket || source !== scope() || !candidates().some(tab => tab.id === id && tab.url === target.url)) return;
      if (image) {
        if (!target.private) preview.set({ id, image, url: target.url, scope: source });
        return;
      }
      switching.set(true);
      if (isDesktop) claimDesktopTab(props.windowId, id);
      else await nshPlatform.bindWindowTabFor(props.windowId, id);
      nav.set(null);
      progress.set({ loading: false, progress: 0 });
      findOpen.set(false);
      findResult.set(null);
      tabId.set(id);
      tabsOpen.set(false);
    } catch {
      if (request === ticket) switchFailed.set(true);
    } finally {
      if (request === ticket) switching.set(false);
    }
  };

  effect(() => {
    const id = tabId();
    if (!id) return;
    const showing = consent.activePrompt()?.tabId === id;
    nshPlatform.configureWindowPermissionPrompt?.(id, showing);
    cleanup(() => {
      nshPlatform.configureWindowPermissionPrompt?.(id, false);
    });
  });

  return (
    <I18nProvider language={prefs.language}>
      <ThemeScope theme={prefs.theme}>
        <WindowChrome
          windowId={props.windowId}
          tabId={isDesktop ? currentTab()?.id ?? null : tabId()}
          workspaceId={space()}
          url={activeUrl()}
          nav={nav()}
          loading={progress().loading}
          progress={progress().progress}
          privateTab={Boolean(currentTab()?.private)}
          prefs={prefs}
          snapshot={snapshot()}
          candidates={candidates()}
          tabsOpen={tabsOpen()}
          mirror={mirror()}
          switchFailed={switchFailed()}
          onOpenTabs={() => tabsOpen.set(true)}
          onCloseTabs={closeTabs}
          onSelectTab={id => void selectTab(id)}
          addressOpen={addressOpen()}
          findOpen={findOpen()}
          findResult={findResult()}
          prompt={consent.activePrompt()?.tabId === tabId() ? consent.activePrompt() : null}
          onSurfaceRef={(ref) => {
            surfaceRef = ref ?? undefined;
          }}
          onNavigation={(ev) => {
            if (ev.tabId !== tabId()) return;
            nav.set(ev);
            if (isDesktop) progress.set({ loading: ev.loading, progress: 0 });
            if (ev.tabId) {
              void nshController.navigated(ev);
            }
          }}
          onBack={() => BrowserSurfaceCommands.goBack(surfaceRef)}
          onForward={() => BrowserSurfaceCommands.goForward(surfaceRef)}
          onReload={() => {
            if (progress().loading) BrowserSurfaceCommands.stop(surfaceRef);
            else BrowserSurfaceCommands.reload(surfaceRef);
          }}
          onOpenAddress={() => addressOpen.set(true)}
          onCloseAddress={() => addressOpen.set(false)}
          onNavigateUrl={(url) => {
            const id = tabId();
            if (!id) return;
            BrowserSurfaceCommands.loadUrl(surfaceRef, url);
          }}
          onToggleFind={() => findOpen.update((v) => !v)}
          onCloseFind={() => findOpen.set(false)}
          onDecidePermission={(allow, remember) => void consent.decidePrompt(allow, remember)}
          onCloseWindow={closeWindow}
        />
      </ThemeScope>
    </I18nProvider>
  );
}

function WindowChrome(props: {
  windowId: string;
  tabId: string | null;
  url: string;
  nav: Navigation | null;
  loading: boolean;
  progress: number;
  privateTab: boolean;
  workspaceId: string | undefined;
  prefs: ReturnType<typeof createBrowserPreferences>;
  snapshot: Snapshot | null;
  addressOpen: boolean;
  findOpen: boolean;
  findResult: { tabId: string; current: number; total: number } | null;
  prompt: ReturnType<typeof createConsentPermissions>["activePrompt"] extends () => infer R ? R : never;
  onSurfaceRef: (ref: BrowserSurfaceRef | null) => void;
  onNavigation: (ev: Navigation) => void;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onOpenAddress: () => void;
  onCloseAddress: () => void;
  onNavigateUrl: (url: string) => void;
  onToggleFind: () => void;
  onCloseFind: () => void;
  onDecidePermission: (allow: boolean, remember: boolean) => void;
  onCloseWindow: () => void;
  candidates: Snapshot["tabs"];
  tabsOpen: boolean;
  mirror: string | null;
  switchFailed: boolean;
  onOpenTabs: () => void;
  onCloseTabs: () => void;
  onSelectTab: (id: string) => void;
}) {
  const { t } = useI18n();
  return (
    <View
      class={isDesktop ? "bg-chrome" : "flex-1 bg-chrome"}
      style={{
        ...(isDesktop ? Window.get(props.windowId)?.state()?.contentBounds.size ?? windowSize() : {}),
        paddingTop: "env(safe-area-inset-top)",
        paddingBottom: "env(safe-area-inset-bottom)",
      }}
    >
      <View class="h-[44px] px-2.5 flex-row items-center gap-1.5 bg-surface-elevated border-b border-hairline">
        <IconButton
          label={t("common.back")}
          icon="back"
          disabled={!props.nav?.canGoBack}
          onPress={props.onBack}
        />
        <IconButton
          label={t("chrome.forward")}
          icon="forward"
          disabled={!props.nav?.canGoForward}
          onPress={props.onForward}
        />
        <AddressTrigger
          compact
          url={props.url}
          loading={props.loading}
          privateTab={props.privateTab}
          onPress={props.onOpenAddress}
          onReload={props.onReload}
        />
        <IconButton testID="window-tabs" label={t("window.tabs")} icon="tabs" onPress={props.onOpenTabs} />
        <IconButton label={t("find.inPage")} icon="search" onPress={props.onToggleFind} />
        <IconButton label={t("common.close")} icon="close" onPress={props.onCloseWindow} />
      </View>
      <LoadBar loading={props.loading} progress={props.progress} />
      <View class="flex-1 bg-surface relative">
        <If
          when={props.tabId}
          else={
            <View class="flex-1 items-center justify-center">
              <Text class="text-body text-ink-muted">Loading window…</Text>
            </View>
          }
        >
          {(id) => (
            <BrowserSurface
              ref={props.onSurfaceRef}
              tabId={id()}
              initialUrl={props.url}
              privateTab={props.privateTab} workspaceId={props.workspaceId}
              active
              canEdgeBack={Boolean(props.nav?.canGoBack)}
              canEdgeForward={Boolean(props.nav?.canGoForward)}
              refreshAccentColor={props.prefs.theme().accentStrong}
              refreshSurfaceColor={props.prefs.theme().surfaceElevated}
              onNavigation={props.onNavigation}
              onEdgeNavigate={({ direction }) => {
                if (direction === "back") props.onBack();
                else if (direction === "forward") props.onForward();
              }}
              class="flex-1"
            />
          )}
        </If>
        <FindBar
          open={props.findOpen}
          tabId={props.tabId}
          result={props.findResult}
          onClose={props.onCloseFind}
        />
      </View>
      <AddressBox
        open={props.addressOpen}
        initialValue={props.url}
        searchEngine={props.prefs.ui().searchEngine}
        siteSearches={props.prefs.ui().siteSearches}
        remoteSuggestions={props.prefs.ui().remoteSuggestions}
        activeTab={props.tabId ? { id: props.tabId, private: props.privateTab } : null}
        sources={() => ({
          favorites: props.candidates.filter(tab => tab.favorite),
          tabs: props.candidates,
          bookmarks: props.snapshot?.bookmarks ?? [],
          history: [],
        })}
        onSubmitUrl={props.onNavigateUrl}
        onSelectTab={props.onSelectTab}
        onClose={props.onCloseAddress}
      />
      <ModalOverlay open={props.tabsOpen} onClose={props.onCloseTabs}>
        <DialogCard variant="editor">
          <DialogHeader title={<Text class="text-title text-ink">{t("window.tabs")}</Text>} closeLabel={t("common.close")} onClose={props.onCloseTabs} />
          <Scroll class="max-h-[280px]" contentClass="gap-1">
            <Each of={props.candidates} key={tab => tab.id}>
              {tab => <UiButton testID={`window-candidate-${tab().id}`} label={tab().customTitle || tab().title || tab().url} variant={tab().id === props.tabId ? "primary" : "default"} onPress={() => props.onSelectTab(tab().id)} />}
            </Each>
          </Scroll>
          <If when={props.mirror}>{image => <Image src={image()} style={{ width: "100%", height: 180, opacity: 0.72 }} />}</If>
          <If when={props.switchFailed}><Text class="text-body text-error-ink">{t("window.tabInUse")}</Text></If>
        </DialogCard>
      </ModalOverlay>
      <PermissionDialog prompt={props.prompt} onDecide={props.onDecidePermission} />
    </View>
  );
}
