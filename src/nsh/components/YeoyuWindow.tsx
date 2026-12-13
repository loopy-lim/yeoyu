import { cleanup, computed, effect, signal, View, Text } from "nsh";
import { nshController } from "@/app/lib/nshControllerRuntime";
import { NEW_TAB_URL } from "@/domains/tabs/constants/tabDefaults";
import type { Snapshot } from "@/shared/core/types";
import {
  BrowserSurface,
  BrowserSurfaceCommands,
  type BrowserSurfaceRef,
  type Navigation,
} from "@/shared/platform/component/NshBrowserSurface";
import { onHostEvent } from "@/shared/platform/lib/nshHost";
import { nshPlatform } from "@/shared/platform/lib/nshPlatform";
import { createBrowserPreferences } from "../hooks/useBrowserPreferences";
import { createConsentPermissions } from "../hooks/useConsentPermissions";
import { I18nProvider, useI18n } from "../ui/i18n";
import { IconButton } from "../ui/primitives";
import { ThemeScope } from "../ui/theme";
import { AddressBox, AddressTrigger, FindBar, LoadBar } from "./navigation";
import { PermissionDialog } from "./dialogs";

export function YeoyuWindow(props: { windowId: string; initialTabId?: string | null }) {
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
          await nshPlatform.bindWindowTabFor?.(props.windowId, target).catch(() => undefined);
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

  const activeUrl = computed(() => nav()?.url ?? currentTab()?.url ?? NEW_TAB_URL);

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
          tabId={tabId()}
          url={activeUrl()}
          nav={nav()}
          loading={progress().loading}
          progress={progress().progress}
          privateTab={Boolean(currentTab()?.private)}
          prefs={prefs}
          snapshot={snapshot()}
          addressOpen={addressOpen()}
          findOpen={findOpen()}
          findResult={findResult()}
          prompt={consent.activePrompt()?.tabId === tabId() ? consent.activePrompt() : null}
          onSurfaceRef={(ref) => {
            surfaceRef = ref;
          }}
          onNavigation={(ev) => {
            nav.set(ev);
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
          onCloseWindow={() => void nshPlatform.closeWindowFor?.(props.windowId)}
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
  prefs: ReturnType<typeof createBrowserPreferences>;
  snapshot: Snapshot | null;
  addressOpen: boolean;
  findOpen: boolean;
  findResult: { tabId: string; current: number; total: number } | null;
  prompt: ReturnType<typeof createConsentPermissions>["activePrompt"] extends () => infer R ? R : never;
  onSurfaceRef: (ref: BrowserSurfaceRef) => void;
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
}) {
  const { t } = useI18n();
  return (
    <View
      class="flex-1 bg-chrome"
      style={{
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
          favorites: (props.snapshot?.tabs ?? []).filter((t) => t.favorite),
          tabs: props.snapshot?.tabs ?? [],
          bookmarks: props.snapshot?.bookmarks ?? [],
          history: [],
        })}
        onSubmitUrl={props.onNavigateUrl}
        onSelectTab={() => undefined}
        onClose={props.onCloseAddress}
      />
      <PermissionDialog prompt={props.prompt} onDecide={props.onDecidePermission} />
    </View>
  );
}
