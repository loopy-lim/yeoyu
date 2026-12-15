import { effect, Image, Scroll, signal, Text, View, windowSize } from "nsh";
import { Input } from "nsh/base";
import type { BrowserController } from "@/app/lib/BrowserController";
import {
  updateSitePreference,
  type BrowserToolsConfig,
  type BrowserToolsUpdate,
  type TrackingProtection,
} from "@/app/lib/browserWorkflows";
import {
  bookmarksToHtml,
  bookmarkHtmlToArchive,
  portablePresentation,
} from "@/domains/library/lib/workArchive";
import { searchEngineOptions } from "@/domains/navigation/query/suggestions";
import { SiteSearchEditor, ToolbarEditor } from "./PreferenceEditors";
import type { OptionalEngine } from "@/domains/sync/lib/optionalUploads";
import {
  ANDROID_PERMISSION_KINDS,
  type AndroidPermissionKind,
  type AndroidPermissionSnapshot,
} from "@/domains/permissions/lib/consent";
import type {
  PermissionDecision,
  SitePermission,
} from "@/domains/permissions/lib/permissions";
import {
  FRAME_PX_MAX,
  FRAME_PX_MIN,
  FRAME_PX_STEP,
  FRAME_SIDES,
  normalizeCustomColor,
  type ColorMode,
  type ColorSource,
  type LanguagePreference,
  type PermissionKind,
  type PhoneChromeLayout,
  type UiPreferenceAction,
  type UiPreferences,
} from "@/domains/settings/lib/uiPreferences";
import { defaultToolbar, minimalToolbar } from "@/domains/settings/lib/toolbar";
import { archivePeriods, type ArchiveDays } from "@/domains/tabs/lib/tabArchive";
import {
  SIDEBAR_WIDTH_MAX,
  SIDEBAR_WIDTH_MIN,
  SIDEBAR_WIDTH_STEP,
} from "@/domains/workspaces/lib/sidebarSizing";
import type { SyncStoreState } from "@/domains/sync/lib/syncStore";
import { isDesktop } from "@/shared/platform/lib/desktopPages";
import { desktopHost } from "@/shared/platform/lib/desktopHost";
import { nshPlatform, nshPortableFiles } from "@/shared/platform/lib/nshPlatform";
import type {
  BrowserExtensionsState,
  ExtensionSearchResult,
  InstalledBrowserExtension,
} from "../hooks/useBrowserExtensions";
import type { DownloadEntry, SecurityState } from "../hooks/useBrowserWorkflows";
import type { PictureInPictureState } from "../hooks/usePictureInPicture";
import { ChromeIcon } from "../ui/ChromeIcon";
import { useI18n } from "../ui/i18n";
import {
  Badge,
  Card,
  DialogCard,
  DialogHeader,
  HapticSwitch,
  IconButton,
  ModalOverlay,
  UiButton,
} from "../ui/primitives";
import { useThemeAccessor } from "../ui/theme";

type SectionId =
  | "browsing"
  | "appearance"
  | "website"
  | "permissions"
  | "extensions"
  | "privacy"
  | "sync"
  | "data"
  | "media"
  | "advanced";

export function ExtensionActionsBar(props: {
  extensions: readonly InstalledBrowserExtension[];
  onOpenAction: (id: string) => void;
}) {
  const actionable = () =>
    props.extensions.filter((ext) => ext.enabled && ext.hasAction);

  return (
    <If when={actionable().length > 0}>
      <View class="flex-row items-center gap-1">
        <Each of={actionable()} key={(ext) => ext.id}>
          {(ext) => (
            <View
              role="button"
              accessibilityLabel={ext().name}
              onPress={() => props.onOpenAction(ext().id)}
              class="w-[30px] h-[30px] rounded-[7px] items-center justify-center bg-field-on-chrome active:opacity-60"
            >
              <If
                when={ext().icon}
                else={
                  <Text class="text-micro font-bold text-ink">
                    {(ext().name[0] || "E").toUpperCase()}
                  </Text>
                }
              >
                {(src) => (
                  <Image src={src()} style={{ width: 16, height: 16 }} />
                )}
              </If>
            </View>
          )}
        </Each>
      </View>
    </If>
  );
}

export function SettingsDialog(props: {
  open: boolean;
  ui: UiPreferences;
  hydrated: boolean;
  toolsConfig: BrowserToolsConfig;
  onSaveTools: (update: BrowserToolsUpdate) => Promise<void>;
  activeTabId: string | null;
  activeUrl: string;
  activePrivate: boolean;
  security: SecurityState | undefined;
  siteRules: readonly SitePermission[];
  androidPermissions: AndroidPermissionSnapshot;
  onRequestAndroidPermission: (kind: AndroidPermissionKind) => Promise<boolean>;
  onOpenAndroidPermissionSettings: () => Promise<void>;
  onDecideSitePermission: (origin: string, kind: PermissionKind, decision: PermissionDecision) => Promise<void>;
  onRevokeSitePermission: (origin: string, kind: PermissionKind) => Promise<void>;
  onClearAllPermissions: () => Promise<void>;
  extensionsState: BrowserExtensionsState;
  extensionSearchResults: readonly ExtensionSearchResult[];
  extensionSearching: boolean;
  onSearchExtensions: (query: string) => Promise<void>;
  onInstallExtension: (slug: string) => Promise<void>;
  onModifyExtension: (id: string, op: "enabled" | "private" | "update" | "remove", value: boolean) => Promise<void>;
  onOpenExtensionOptions: (id: string) => Promise<void>;
  downloads: readonly DownloadEntry[];
  onOpenDownload: (id: string) => void;
  onCancelDownload: (id: string) => void;
  syncAvailable: boolean;
  syncState: SyncStoreState;
  onSyncConnect: () => void;
  onSyncCancel: () => void;
  onSyncNow: (engine?: OptionalEngine) => void;
  onSyncDisconnect: () => void;
  syncDisconnectFailed: boolean;
  onSyncRetryLoad: () => void;
  pipState: PictureInPictureState;
  onEnterPip: () => void;
  onOpenPipSettings: () => void;
  controller: BrowserController;
  onUpdateUi: (action: UiPreferenceAction) => void;
  onOpenHistory: () => void;
  onOpenBookmarks: () => void;
  onOpenBoosts: () => void;
  onOpenCommands: () => void;
  onOpenKeyboard: () => void;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const theme = useThemeAccessor();
  const section = signal<SectionId>("browsing");
  const query = signal("");
  const extQuery = signal("");
  const customHex = signal("#7a7099");
  const dnsUri = signal("");
  const send = signal<OptionalEngine | null>(null);
  const privateGrant = signal<string | null>(null);
  effect(() => {
    if (!props.open || section() !== "sync" || props.syncState.connection !== "connected") send.set(null);
    if (!props.open || section() !== "extensions") privateGrant.set(null);
  });
  const modifyExtension = (id: string, op: "enabled" | "private" | "update" | "remove", value: boolean) => {
    privateGrant.set(null);
    void props.onModifyExtension(id, op, value).catch(error => props.onError(String(error)));
  };

  effect(() => {
    if (props.open) {
      customHex.set(props.ui.customColor ?? "#7a7099");
      dnsUri.set(props.toolsConfig.secureDnsUri ?? "");
    }
  });

  const currentOrigin = () => {
    try {
      const parsed = new URL(props.activeUrl);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") return parsed.origin;
      return null;
    } catch {
      return null;
    }
  };

  const sections = (): { id: SectionId; title: string; keywords: string }[] => [
    { id: "browsing", title: t("category.browsing"), keywords: "language search engine restore scale" },
    { id: "appearance", title: t("category.appearance"), keywords: "theme color sidebar toolbar layout frame" },
    { id: "website", title: t("category.website"), keywords: "desktop site security certificate" },
    { id: "permissions", title: t("category.permissions"), keywords: "camera microphone location notifications autoplay" },
    { id: "extensions", title: t("category.extensions"), keywords: "addons extensions ublock" },
    { id: "privacy", title: t("category.privacy"), keywords: "tracking protection dns cookies cache clear" },
    { id: "sync", title: t("sync.title"), keywords: "firefox sync account bookmarks tabs" },
    { id: "data", title: t("category.data"), keywords: "downloads history bookmarks archive export import" },
    { id: "media", title: t("category.media"), keywords: "pip picture in picture video" },
    { id: "advanced", title: t("category.advanced"), keywords: "memory archive boosts commands keyboard" },
  ];

  const openFirefox = (action: "page" | "addons" | "translations") => {
    if (!props.activeTabId || props.activePrivate) return;
    void desktopHost().openFirefox(props.activeTabId, action).catch(error => props.onError(String(error)));
  };

  const visibleSections = () => {
    const q = query().trim().toLowerCase();
    const available = sections().filter(section => !isDesktop || !["website", "permissions", "privacy", "media"].includes(section.id));
    if (!q) return available;
    return available.filter(
      (s) => s.title.toLowerCase().includes(q) || s.keywords.includes(q)
    );
  };

  const wide = () => windowSize().width >= 720;

  const exportWork = async (asHtml: boolean) => {
    try {
      const pres = portablePresentation(
        props.ui,
        props.controller.getSnapshot()?.workspaces ?? []
      );
      const raw = await props.controller.exportArchive(pres);
      const payload = asHtml ? bookmarksToHtml(raw) : raw;
      const res = await nshPortableFiles.chooseExport(payload, asHtml);
      if (res === "saved") {
        props.onNotice(asHtml ? t("archive.bookmarksExported") : t("archive.workExported"));
      }
    } catch (err) {
      props.onError(err instanceof Error ? err.message : String(err));
    }
  };

  const importWork = async () => {
    try {
      const raw = await nshPortableFiles.chooseImport();
      if (!raw) return;
      const trimmed = raw.trim();
      const archiveJson = trimmed.startsWith("<")
        ? bookmarkHtmlToArchive(raw)
        : raw;
      await props.controller.importArchive(archiveJson, true, false);
      props.onNotice(t("archive.imported"));
    } catch (err) {
      props.onError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <ModalOverlay open={props.open} onClose={props.onClose}>
      <DialogCard variant="wide" class="flex-1 max-h-[92%] p-4 gap-3">
        <DialogHeader
          title={<Text testID="settings-title" class="text-title font-bold text-ink">{t("settings.title")}</Text>}
          closeLabel={t("settings.close")}
          onClose={props.onClose}
        />

        <Input
          value={query()}
          placeholder={t("settings.search")}
          onChange={({ value }) => query.set(value)}
          class="h-[38px] rounded-control bg-sunken px-3 text-body text-ink border border-hairline"
        />

        <View class={`flex-1 gap-3 ${wide() ? "flex-row" : "flex-col"}`}>
          {/* Navigation list */}
          <Scroll
            horizontal={!wide()}
            class={wide() ? "w-[200px] shrink-0" : "grow-0 shrink-0"}
            contentClass={wide() ? "gap-1 pb-2" : "flex-row gap-1.5 pb-1"}
          >
            <Each of={visibleSections()} key={(s) => s.id}>
              {(item) => (
                <View
                  role="button"
                  testID={`settings-nav-${item().id}`}
                  onPress={() => section.set(item().id)}
                  class={`px-3 py-2 rounded-control ${section() === item().id ? "bg-sunken-strong" : "bg-sunken active:opacity-70"}`}
                >
                  <Text class="text-body font-semibold text-ink">{item().title}</Text>
                </View>
              )}
            </Each>
          </Scroll>

          {/* Active section content */}
          <Scroll class="flex-1" contentClass="gap-3 pb-6">
            <If when={section() === "browsing"}>
              <Card class="p-3.5 gap-3">
                <Text class="text-body-plus font-semibold text-ink">{t("language.title")}</Text>
                <View class="flex-row flex-wrap gap-2">
                  {(["system", "ko", "en"] as LanguagePreference[]).map((lang) => (
                    <UiButton
                      label={t(`language.${lang}`)}
                      variant={(props.ui.language ?? "system") === lang ? "primary" : "default"}
                      onPress={() => props.onUpdateUi({ type: "setLanguage", language: lang })}
                    />
                  ))}
                </View>
              </Card>

              <Card class="p-3.5 gap-3">
                <Text class="text-body-plus font-semibold text-ink">{t("browsing.searchEngine")}</Text>
                <View class="flex-row flex-wrap gap-2">
                  <Each of={searchEngineOptions(props.ui.siteSearches)} key={engine => engine.id}>
                    {engine => <UiButton label={engine().label}
                      variant={props.ui.searchEngine === engine().id ? "primary" : "default"}
                      onPress={() => props.onUpdateUi({ type: "setSearchEngine", searchEngine: engine().id })} />}
                  </Each>
                </View>
                <View class="flex-row items-center justify-between pt-1">
                  <Text class="text-body text-ink flex-1">{t("browsing.remoteSuggestions")}</Text>
                  <HapticSwitch
                    checked={props.ui.remoteSuggestions}
                    onChange={(enabled) => props.onUpdateUi({ type: "setRemoteSuggestions", enabled })}
                  />
                </View>
                <SiteSearchEditor ui={props.ui} update={props.onUpdateUi} />
              </Card>

              <Card class="p-3.5 gap-3">
                <View class="flex-row items-center justify-between">
                  <Text class="text-body text-ink flex-1">Restore sessions on launch</Text>
                  <HapticSwitch
                    checked={props.toolsConfig.restoreSessions}
                    onChange={(val) =>
                      void props.onSaveTools((cur) => ({ ...cur, restoreSessions: val }))
                    }
                  />
                </View>
                <View class="flex-row items-center justify-between">
                  <Text class="text-body text-ink">
                    {`Text scale: ${Math.round(props.toolsConfig.textScale * 100)}%`}
                  </Text>
                  <View class="flex-row items-center gap-1.5">
                    <IconButton
                      label={t("appearance.decreaseWidth")}
                      icon="minus"
                      onPress={() =>
                        void props.onSaveTools((cur) => ({
                          ...cur,
                          textScale: Math.max(0.5, Math.round((cur.textScale - 0.1) * 10) / 10),
                        }))
                      }
                    />
                    <IconButton
                      label={t("appearance.increaseWidth")}
                      icon="plus"
                      onPress={() =>
                        void props.onSaveTools((cur) => ({
                          ...cur,
                          textScale: Math.min(2.0, Math.round((cur.textScale + 0.1) * 10) / 10),
                        }))
                      }
                    />
                  </View>
                </View>
                <UiButton
                  label={t("tools.setDefault")}
                  onPress={() => void nshPlatform.requestDefaultBrowser()}
                />
              </Card>
            </If>

            <If when={section() === "appearance"}>
              <Card class="p-3.5 gap-3">
                <Text class="text-body-plus font-semibold text-ink">{t("color.themes")}</Text>
                <View class="flex-row flex-wrap gap-2">
                  {(["lavender", "warm"] as const).map((app) => (
                    <UiButton
                      label={app}
                      variant={props.ui.appearance === app ? "primary" : "default"}
                      onPress={() => props.onUpdateUi({ type: "setAppearance", appearance: app })}
                    />
                  ))}
                </View>
                <View class="flex-row flex-wrap gap-2">
                  {(["system", "light", "dark"] as ColorMode[]).map((mode) => (
                    <UiButton
                      label={mode}
                      variant={(props.ui.colorMode ?? "system") === mode ? "primary" : "default"}
                      onPress={() => props.onUpdateUi({ type: "setColorMode", colorMode: mode })}
                    />
                  ))}
                </View>
                <View class="flex-row flex-wrap gap-2">
                  {(["appearance", "space", "custom"] as ColorSource[]).map((src) => (
                    <UiButton
                      label={src}
                      variant={(props.ui.colorSource ?? "space") === src ? "primary" : "default"}
                      onPress={() => props.onUpdateUi({ type: "setColorSource", source: src })}
                    />
                  ))}
                </View>
                <View class="flex-row gap-2">
                  <Input
                    value={customHex()}
                    placeholder="#7a7099"
                    onChange={({ value }) => customHex.set(value)}
                    class="flex-1 h-[38px] rounded-control bg-sunken px-3 text-body text-ink border border-hairline"
                  />
                  <UiButton
                    label={t("color.apply")}
                    onPress={() => {
                      const valid = normalizeCustomColor(customHex());
                      if (valid) {
                        props.onUpdateUi({ type: "setCustomColor", color: valid });
                        props.onUpdateUi({ type: "setColorSource", source: "custom" });
                      }
                    }}
                  />
                </View>
              </Card>

              <Card class="p-3.5 gap-3">
                <Text class="text-body-plus font-semibold text-ink">{t("appearance.sidebar")}</Text>
                <View class="flex-row items-center justify-between">
                  <Text class="text-body text-ink">{`${t("appearance.sidebarWidth")}: ${props.ui.sidebarWidth}dp`}</Text>
                  <View class="flex-row gap-1.5">
                    <IconButton
                      label={t("appearance.decreaseWidth")}
                      icon="minus"
                      disabled={props.ui.sidebarWidth <= SIDEBAR_WIDTH_MIN}
                      onPress={() =>
                        props.onUpdateUi({
                          type: "setSidebarWidth",
                          width: props.ui.sidebarWidth - SIDEBAR_WIDTH_STEP,
                        })
                      }
                    />
                    <IconButton
                      label={t("appearance.increaseWidth")}
                      icon="plus"
                      disabled={props.ui.sidebarWidth >= SIDEBAR_WIDTH_MAX}
                      onPress={() =>
                        props.onUpdateUi({
                          type: "setSidebarWidth",
                          width: props.ui.sidebarWidth + SIDEBAR_WIDTH_STEP,
                        })
                      }
                    />
                  </View>
                </View>
                <View class="flex-row gap-2">
                  <UiButton
                    label={t("toolbar.default")}
                    onPress={() => props.onUpdateUi({ type: "setToolbar", toolbar: defaultToolbar })}
                  />
                  <UiButton
                    label={t("toolbar.minimal")}
                    onPress={() => props.onUpdateUi({ type: "setToolbar", toolbar: minimalToolbar })}
                  />
                </View>
                <View class="flex-row flex-wrap gap-2">
                  {(["bottom", "top", "hybrid"] as PhoneChromeLayout[]).map((layout) => (
                    <UiButton
                      label={layout}
                      variant={(props.ui.phoneChromeLayout ?? "bottom") === layout ? "primary" : "default"}
                      onPress={() => props.onUpdateUi({ type: "setPhoneChromeLayout", layout })}
                    />
                  ))}
                </View>
                <View class="flex-row items-center justify-between">
                  <Text class="text-body text-ink">{t("appearance.hideStatus")}</Text>
                  <HapticSwitch
                    checked={props.ui.fullscreen}
                    onChange={(fullscreen) => props.onUpdateUi({ type: "setFullscreen", fullscreen })}
                  />
                </View>
                <View class="flex-row items-center justify-between gap-2">
                  <Text class="flex-1 text-body text-ink">{t("appearance.compactMode")}</Text>
                  <HapticSwitch checked={!!props.ui.compactMode} onChange={() => props.onUpdateUi({ type: "toggleCompactMode" })} />
                </View>
                <ToolbarEditor ui={props.ui} update={props.onUpdateUi} />
                <Each of={FRAME_SIDES} key={(side) => side}>
                  {(side) => (
                    <View class="flex-row items-center justify-between">
                      <Text class="text-body text-ink">{`${t(`side.${side()}`)}: ${props.ui.framePx[side()]}px`}</Text>
                      <View class="flex-row gap-1.5">
                        <IconButton
                          label={t("appearance.decreaseFrame", { side: t(`side.${side()}`) })}
                          icon="minus"
                          disabled={props.ui.framePx[side()] <= FRAME_PX_MIN}
                          onPress={() =>
                            props.onUpdateUi({
                              type: "setFramePx",
                              side: side(),
                              value: props.ui.framePx[side()] - FRAME_PX_STEP,
                            })
                          }
                        />
                        <IconButton
                          label={t("appearance.increaseFrame", { side: t(`side.${side()}`) })}
                          icon="plus"
                          disabled={props.ui.framePx[side()] >= FRAME_PX_MAX}
                          onPress={() =>
                            props.onUpdateUi({
                              type: "setFramePx",
                              side: side(),
                              value: props.ui.framePx[side()] + FRAME_PX_STEP,
                            })
                          }
                        />
                      </View>
                    </View>
                  )}
                </Each>
                <UiButton
                  label={t("appearance.resetLayout")}
                  onPress={() => props.onUpdateUi({ type: "resetLayout" })}
                />
              </Card>
            </If>

            <If when={section() === "website"}>
              <Card class="p-3.5 gap-3">
                <Text class="text-body-plus font-semibold text-ink">
                  {currentOrigin() ?? props.activeUrl}
                </Text>
                <If when={props.security}>
                  {(sec) => (
                    <Text class="text-body text-ink-muted">
                      {sec().secure
                        ? `HTTPS (${sec().issuer || sec().host || "verified"})`
                        : "Insecure connection"}
                    </Text>
                  )}
                </If>
                <If when={currentOrigin() && !props.activePrivate}>
                  {() => {
                    const site = () => {
                      const origin = currentOrigin();
                      return origin
                        ? props.toolsConfig.sites.find((s) => s.origin === origin)
                        : undefined;
                    };
                    return (
                      <View class="gap-2">
                        <View class="flex-row items-center justify-between">
                          <Text class="text-body text-ink">Request desktop site</Text>
                          <HapticSwitch
                            checked={site()?.desktop ?? true}
                            onChange={(desktop) => {
                              const origin = currentOrigin();
                              if (origin) {
                                void props.onSaveTools(updateSitePreference(origin, { desktop }));
                              }
                            }}
                          />
                        </View>
                        <View class="flex-row items-center justify-between">
                          <Text class="text-body text-ink">Keep tab alive in background</Text>
                          <HapticSwitch
                            checked={Boolean(site()?.keepAlive)}
                            onChange={(keepAlive) => {
                              const origin = currentOrigin();
                              if (origin) {
                                void props.onSaveTools(updateSitePreference(origin, { keepAlive }));
                              }
                            }}
                          />
                        </View>
                      </View>
                    );
                  }}
                </If>
              </Card>
            </If>

            <If when={section() === "permissions"}>
              <Card class="p-3.5 gap-2.5">
                <Text class="text-body-plus font-semibold text-ink">{t("consent.deviceTitle")}</Text>
                <Each of={ANDROID_PERMISSION_KINDS} key={(k) => k}>
                  {(kind) => (
                    <View class="flex-row items-center justify-between py-1">
                      <View class="flex-1">
                        <Text class="text-body font-medium text-ink">{kind()}</Text>
                        <Text class="text-small text-ink-faint">{props.androidPermissions[kind()]}</Text>
                      </View>
                      <UiButton
                        label={t("consent.grant")}
                        onPress={() => void props.onRequestAndroidPermission(kind())}
                      />
                    </View>
                  )}
                </Each>
                <UiButton
                  label={t("pip.androidSettings")}
                  onPress={() => void props.onOpenAndroidPermissionSettings()}
                />
              </Card>

              <Card class="p-3.5 gap-2.5">
                <View class="flex-row items-center justify-between">
                  <Text class="text-body-plus font-semibold text-ink">Site rules</Text>
                  <If when={props.siteRules.length > 0}>
                    <UiButton
                      label={t("common.clear")}
                      variant="destructive"
                      onPress={() => void props.onClearAllPermissions()}
                    />
                  </If>
                </View>
                <Each of={props.siteRules} key={(r) => `${r.origin}:${r.kind}`}>
                  {(rule) => (
                    <View class="flex-row items-center justify-between py-1 border-b border-hairline">
                      <View class="flex-1">
                        <Text class="text-body text-ink truncate">{rule().origin}</Text>
                        <Text class="text-small text-ink-faint">{`${rule().kind} · ${rule().decision}`}</Text>
                      </View>
                      <IconButton
                        label={t("common.close")}
                        icon="trash"
                        size={28}
                        iconSize={13}
                        onPress={() => void props.onRevokeSitePermission(rule().origin, rule().kind)}
                      />
                    </View>
                  )}
                </Each>
              </Card>
            </If>

            <If when={isDesktop && section() === "extensions"}>
              <Card class="p-3.5 gap-3">
                <Text class="text-title text-ink">Firefox</Text>
                <Text class="text-body text-ink-muted">{t("firefox.detail")}</Text>
                <If when={!props.activePrivate && props.activeTabId} else={<Text class="text-body text-ink">{t("firefox.private")}</Text>}>
                  <UiButton testID="firefox-page" disabled={!currentOrigin()} label={t("firefox.open")} onPress={() => openFirefox("page")} />
                  <UiButton testID="firefox-addons" label={t("firefox.addons")} onPress={() => openFirefox("addons")} />
                  <UiButton label={t("firefox.translations")} onPress={() => openFirefox("translations")} />
                </If>
              </Card>
            </If>
            <If when={!isDesktop && section() === "extensions"}>
              <Card class="p-3.5 gap-3">
                <View class="flex-row gap-2">
                  <Input
                    value={extQuery()}
                    placeholder={t("settings.search")}
                    onChange={({ value }) => extQuery.set(value)}
                    onSubmit={() => void props.onSearchExtensions(extQuery())}
                    class="flex-1 h-[38px] rounded-control bg-sunken px-3 text-body text-ink border border-hairline"
                  />
                  <UiButton
                    label={t("settings.search")}
                    variant="primary"
                    disabled={props.extensionSearching}
                    onPress={() => void props.onSearchExtensions(extQuery())}
                  />
                </View>
                <Each of={props.extensionSearchResults} key={(r) => r.slug}>
                  {(res) => (
                    <View class="flex-row items-center justify-between py-1.5 border-b border-hairline gap-2">
                      <View class="flex-1">
                        <Text class="text-body font-semibold text-ink truncate">{res().name}</Text>
                        <Text class="text-small text-ink-faint truncate">{res().summary}</Text>
                      </View>
                      <UiButton
                        label={t("extension.reviewInstall")}
                        onPress={() => void props.onInstallExtension(res().slug)}
                      />
                    </View>
                  )}
                </Each>
              </Card>

              <Card class="p-3.5 gap-2.5">
                <Text class="text-body-plus font-semibold text-ink">{t("extension.installedTitle")}</Text>
                <Each of={props.extensionsState.extensions} key={(e) => e.id}>
                  {(ext) => (
                    <View class="py-2 border-b border-hairline gap-1.5">
                      <View class="flex-row items-center justify-between gap-2">
                        <View class="flex-1">
                          <Text class="text-body font-semibold text-ink">{ext().name}</Text>
                          <Text class="text-small text-ink-faint">{ext().version}</Text>
                        </View>
                        <HapticSwitch
                          checked={ext().enabled}
                          onChange={(enabled) =>
                            modifyExtension(ext().id, "enabled", enabled)
                          }
                        />
                      </View>
                      <View class="flex-row items-center gap-2">
                        <Text class="flex-1 text-body text-ink">{t("extension.private")}</Text>
                        <HapticSwitch checked={ext().privateAllowed} onChange={allow => {
                          if (allow) privateGrant.set(ext().id);
                          else modifyExtension(ext().id, "private", false);
                        }} />
                      </View>
                      <If when={privateGrant() === ext().id}>
                        <Text class="text-body text-ink">{t("extension.privateTitle", { name: ext().name })}</Text>
                        <Text class="text-small text-ink-muted">{t("extension.privateDetail")}</Text>
                        <UiButton label={t("extension.private")} onPress={() => modifyExtension(ext().id, "private", true)} />
                        <UiButton label={t("common.cancel")} onPress={() => privateGrant.set(null)} />
                      </If>
                      <View class="flex-row flex-wrap gap-2">
                        <UiButton label={t("extension.updates")} onPress={() => modifyExtension(ext().id, "update", true)} />
                        <If when={ext().hasOptions}>
                          <UiButton
                            label={t("settings.title")}
                            onPress={() => void props.onOpenExtensionOptions(ext().id)}
                          />
                        </If>
                        <UiButton
                          label={t("extension.remove")}
                          variant="destructive"
                          onPress={() => modifyExtension(ext().id, "remove", true)}
                        />
                      </View>
                    </View>
                  )}
                </Each>
              </Card>
            </If>

            <If when={section() === "privacy"}>
              <Card class="p-3.5 gap-3">
                <Text class="text-body-plus font-semibold text-ink">Tracking protection</Text>
                <View class="flex-row flex-wrap gap-2">
                  {(["engine-default", "standard", "strict"] as TrackingProtection[]).map((level) => (
                    <UiButton
                      label={level}
                      variant={props.toolsConfig.trackingProtection === level ? "primary" : "default"}
                      onPress={() =>
                        void props.onSaveTools((cur) => ({ ...cur, trackingProtection: level }))
                      }
                    />
                  ))}
                </View>
                <Text class="text-body-plus font-semibold text-ink pt-1">Secure DNS (DoH)</Text>
                <View class="flex-row flex-wrap gap-2">
                  {(["auto", "off", "custom"] as const).map((mode) => (
                    <UiButton
                      label={mode}
                      variant={(props.toolsConfig.secureDnsMode ?? "auto") === mode ? "primary" : "default"}
                      onPress={() =>
                        void props.onSaveTools((cur) => ({
                          ...cur,
                          secureDnsMode: mode,
                          ...(mode === "custom" ? { secureDnsUri: dnsUri() } : {}),
                        }))
                      }
                    />
                  ))}
                </View>
                <If when={(props.toolsConfig.secureDnsMode ?? "auto") === "custom"}>
                  <View class="flex-row gap-2">
                    <Input
                      value={dnsUri()}
                      placeholder="https://dns.example/dns-query"
                      onChange={({ value }) => dnsUri.set(value)}
                      class="flex-1 h-[38px] rounded-control bg-sunken px-3 text-body text-ink border border-hairline"
                    />
                    <UiButton
                      label={t("common.save")}
                      onPress={() =>
                        void props.onSaveTools((cur) => ({
                          ...cur,
                          secureDnsMode: "custom",
                          secureDnsUri: dnsUri(),
                        }))
                      }
                    />
                  </View>
                </If>
                <Text class="text-body-plus font-semibold text-ink pt-1">{t("tools.clearTitle")}</Text>
                <View class="flex-row flex-wrap gap-2">
                  {(["cookies", "storage", "cache", "all-site-data"] as const).map((cat) => (
                    <UiButton
                      label={cat}
                      variant="destructive"
                      onPress={() => void nshPlatform.clearBrowserData(null, cat)}
                    />
                  ))}
                </View>
              </Card>
            </If>

            <If when={section() === "sync"}>
              <Card class="p-3.5 gap-3">
                <Text class="text-body-plus font-semibold text-ink">{t("sync.title")}</Text>
                <Text class="text-body text-ink-muted">
                  {props.syncState.connection === "connected"
                    ? props.syncState.email || t("sync.accountFallback")
                    : t("sync.connectDetail")}
                </Text>
                <View class="flex-row flex-wrap gap-2">
                  <If when={!props.syncAvailable}><Text class="text-body text-ink-muted">{t("sync.unavailable")}</Text></If>
                  <If when={props.syncDisconnectFailed}>
                    <Text class="text-body text-ink">{t("sync.disconnectFailed")}</Text>
                  </If>
                  <If when={props.syncState.credentialsUnavailable}>
                    <Text class="text-body text-ink">{t("sync.credentialsUnavailable")}</Text>
                    <UiButton label={t("common.retry")} onPress={props.onSyncRetryLoad} />
                  </If>
                  <If when={props.syncState.connection === "disconnected" && props.syncDisconnectFailed}>
                    <UiButton label={t("common.retry")} onPress={props.onSyncDisconnect} />
                  </If>
                  <If when={props.syncState.connection === "disconnected" && !props.syncState.credentialsUnavailable && !props.syncDisconnectFailed}>
                    <UiButton
                      testID="sync-connect" label={t("sync.connect")}
                      variant="primary"
                      disabled={!props.syncAvailable}
                      onPress={props.onSyncConnect}
                    />
                  </If>
                  <If when={props.syncState.connection === "connecting"}>
                    <UiButton
                      label={t("common.cancel")}
                      onPress={props.onSyncCancel}
                    />
                  </If>
                  <If when={props.syncState.connection === "connected"}>
                    <UiButton
                      label={t("sync.syncNow")}
                      variant="primary"
                      disabled={props.syncState.syncing}
                      onPress={() => props.onSyncNow()}
                    />
                    <UiButton
                      label={t("sync.disconnectAction")}
                      variant="destructive"
                      onPress={props.onSyncDisconnect}
                    />
                    <UiButton label={t("chrome.history")} disabled={props.syncState.syncing} onPress={() => send.set("history")} />
                    <UiButton label={t("command.spaces")} disabled={props.syncState.syncing} onPress={() => send.set("spaces")} />
                    <If when={send()}>
                      <Text class="text-body text-ink">{t(send() === "history" ? "sync.shareHistory" : "sync.shareSpaces")}</Text>
                      <UiButton label={t("sync.sendOnce")} disabled={props.syncState.syncing} onPress={() => {
                        const engine = send();
                        send.set(null);
                        if (engine) props.onSyncNow(engine);
                      }} />
                      <UiButton label={t("common.cancel")} onPress={() => send.set(null)} />
                    </If>
                  </If>
                </View>
              </Card>
            </If>

            <If when={section() === "data"}>
              <Card class="p-3.5 gap-2.5">
                <Text class="text-body-plus font-semibold text-ink">{t("category.data")}</Text>
                <Each of={props.downloads} key={(d) => d.id}>
                  {(dl) => (
                    <View class="flex-row items-center justify-between py-1.5 border-b border-hairline gap-2">
                      <View class="flex-1">
                        <Text class="text-body font-medium text-ink truncate">{dl().filename}</Text>
                        <Text class="text-small text-ink-faint">{dl().state}</Text>
                      </View>
                      <UiButton label={t("pip.open")} onPress={() => props.onOpenDownload(dl().id)} />
                      <IconButton
                        label={t("common.cancel")}
                        icon="close"
                        size={28}
                        iconSize={13}
                        onPress={() => props.onCancelDownload(dl().id)}
                      />
                    </View>
                  )}
                </Each>
              </Card>

              <Card class="p-3.5 gap-2.5">
                <Text class="text-body-plus font-semibold text-ink">{t("archive.exportWorkTitle")}</Text>
                <View class="flex-row flex-wrap gap-2">
                  <UiButton label={t("archive.exportWork")} onPress={() => void exportWork(false)} />
                  <UiButton label={t("archive.exportHtml")} onPress={() => void exportWork(true)} />
                  <UiButton label={t("archive.chooseImport")} variant="primary" onPress={() => void importWork()} />
                </View>
              </Card>

              <Card class="p-3.5 gap-2">
                <UiButton
                  label={t("data.history")}
                  icon="history"
                  onPress={() => {
                    props.onClose();
                    props.onOpenHistory();
                  }}
                />
                <UiButton
                  label={t("data.bookmarks")}
                  icon="folder"
                  onPress={() => {
                    props.onClose();
                    props.onOpenBookmarks();
                  }}
                />
              </Card>
            </If>

            <If when={section() === "media"}>
              <Card class="p-3.5 gap-3">
                <View class="flex-row items-center justify-between">
                  <Text class="text-body text-ink flex-1">{t("pip.automatic")}</Text>
                  <HapticSwitch
                    checked={props.ui.autoPictureInPicture}
                    onChange={(enabled) =>
                      props.onUpdateUi({ type: "setAutoPictureInPicture", enabled })
                    }
                  />
                </View>
                <View class="flex-row flex-wrap gap-2">
                  <UiButton
                    label={t("pip.openNow")}
                    variant="primary"
                    disabled={!props.pipState.supported}
                    onPress={props.onEnterPip}
                  />
                  <UiButton
                    label={t("pip.androidSettings")}
                    onPress={props.onOpenPipSettings}
                  />
                </View>
              </Card>
            </If>

            <If when={section() === "advanced"}>
              <Card class="p-3.5 gap-3">
                <View class="flex-row items-center justify-between">
                  <Text class="text-body text-ink flex-1">Automatic memory saving</Text>
                  <HapticSwitch
                    checked={Boolean(props.toolsConfig.automaticMemorySaving)}
                    onChange={(automaticMemorySaving) =>
                      void props.onSaveTools((cur) => ({ ...cur, automaticMemorySaving }))
                    }
                  />
                </View>
                <View class="flex-row items-center justify-between">
                  <Text class="text-body text-ink flex-1">{t("browsing.externalLinks")}</Text>
                  <HapticSwitch
                    checked={props.ui.externalLinksInLittleArc}
                    onChange={(enabled) =>
                      props.onUpdateUi({ type: "setExternalLinksInLittleArc", enabled })
                    }
                  />
                </View>
                <View class="gap-1.5">
                  <Text class="text-body text-ink">Auto-archive inactive tabs (days)</Text>
                  <View class="flex-row flex-wrap gap-2">
                    {archivePeriods.map((days: ArchiveDays) => (
                      <UiButton
                        label={days === 0 ? t("common.off") : `${days}d`}
                        variant={props.ui.tabArchiveDays === days ? "primary" : "default"}
                        onPress={() => props.onUpdateUi({ type: "setTabArchiveDays", days })}
                      />
                    ))}
                  </View>
                </View>
                <UiButton
                  label={t("common.clear")}
                  onPress={() => void nshPlatform.releaseInactiveTabs()}
                />
              </Card>

              <Card class="p-3.5 gap-2">
                <UiButton
                  label={t("advanced.boosts")}
                  onPress={() => {
                    props.onClose();
                    props.onOpenBoosts();
                  }}
                />
                <UiButton
                  label={t("advanced.commands")}
                  onPress={() => {
                    props.onClose();
                    props.onOpenCommands();
                  }}
                />
                <UiButton
                  label={t("advanced.keyboard")}
                  onPress={() => {
                    props.onClose();
                    props.onOpenKeyboard();
                  }}
                />
              </Card>
            </If>
          </Scroll>
        </View>
      </DialogCard>
    </ModalOverlay>
  );
}
