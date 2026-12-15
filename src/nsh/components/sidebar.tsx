import { effect, PanResponder, Scroll, signal, Text, View, type Accessor } from "nsh";
import type { ToolbarLayout } from "@/domains/settings/lib/toolbar";
import { BrowserSurface, type Navigation } from "@/shared/platform/component/NshBrowserSurface";
import { Input } from "nsh/base";
import type { Bookmark, BookmarkFolder, SplitGroup, Tab, Workspace } from "@/shared/core/types";
import {
  WORKSPACE_PALETTE,
  initialSpacePalette,
  spacePaletteColor,
} from "@/shared/ui/constants/theme";
import type { SpaceStyle } from "@/domains/workspaces/lib/spacePalette";
import type { TabView } from "@/domains/tabs/lib/tabArchive";
import { ChromeIcon } from "../ui/ChromeIcon";
import { useI18n } from "../ui/i18n";
import {
  Badge,
  DialogCard,
  DialogHeader,
  FolderDisclosure,
  IconButton,
  ModalOverlay,
  Separator,
  UiButton,
} from "../ui/primitives";
import { useThemeAccessor } from "../ui/theme";
import { AddressTrigger, Favicon } from "./navigation";

export interface SidebarViewProps {
  toolbar: ToolbarLayout;
  rowHeight: number;
  onReorder: (source: string, target: string) => void;
  onDropTab?: (source: string, x: number, y: number) => void;
  panels: readonly Tab[];
  panelId?: string;
  onPanel: (id: string | null) => void;
  onRemovePanel: (id: string) => void;
  onPanelNavigation: (event: Navigation) => void;
  onSplit: () => void;
  workspace: Workspace | null;
  workspaces: readonly Workspace[];
  favorites: readonly Tab[];
  pinnedTabs: readonly Tab[];
  ordinaryTabs: readonly Tab[];
  archivedTabs: readonly Tab[];
  privateTabs: readonly Tab[];
  bookmarks: readonly Bookmark[];
  folders: readonly BookmarkFolder[];
  splitGroups: readonly SplitGroup[];
  activeTabId: string | null;
  activeUrl: string;
  activeLoading: boolean;
  activePrivate: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  onToggleSidebar: () => void;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onOpenAddress: () => void;
  onNewTab: (privateTab?: boolean) => void;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onTabMenu: (tab: Tab) => void;
  onOpenBookmark: (bookmarkId: string) => void;
  onOpenSplitGroup: (group: SplitGroup) => void;
  onSelectWorkspace: (workspaceId: string) => void;
  onOpenSpaces: () => void;
  onOpenTabOverview: () => void;
  onOpenSettings: () => void;
  onClearUnpinned: () => void;
}

export function SidebarExpanded(props: SidebarViewProps) {
  const { t } = useI18n();
  const theme = useThemeAccessor();
  const expandedFolders = signal<Record<string, boolean>>({});
  const archivedOpen = signal(false);
  const dragTarget = signal<string | null>(null);
  const reorderHandle = (tab: Accessor<Tab>) => {
    const destination = (dy: number) => {
      const rows = props.ordinaryTabs;
      const from = rows.findIndex(item => item.id === tab().id);
      const to = Math.max(0, Math.min(rows.length - 1, from + Math.round(dy / props.rowHeight)));
      return from < 0 || from === to ? null : rows[to]?.id ?? null;
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderMove: (_, gesture) => dragTarget.set(props.onDropTab && gesture.dx > 48 ? null : destination(gesture.dy)),
      onPanResponderTerminate: () => dragTarget.set(null),
      onPanResponderRelease: (_, gesture) => {
        const target = destination(gesture.dy);
        dragTarget.set(null);
        if (props.onDropTab && gesture.dx > 48) props.onDropTab(tab().id, gesture.x0 + gesture.dx, gesture.y0 + gesture.dy);
        else if (target) props.onReorder(tab().id, target);
      },
    }).panHandlers;
  };

  const tabLabel = (tab: Tab) =>
    tab.customTitle ||
    (tab.title && tab.title !== "about:blank"
      ? tab.title
      : tab.url && tab.url !== "about:blank"
        ? tab.url
        : t("chrome.newTab"));

  const toggleFolder = (id: string) => {
    expandedFolders.update((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const rootFolders = () =>
    props.folders.filter((f) => !f.parentFolderId);
  const childFolders = (parentId: string) =>
    props.folders.filter((f) => f.parentFolderId === parentId);
  const bookmarksIn = (folderId: string) =>
    props.bookmarks.filter((b) => (b.folderId ?? "") === folderId);

  const renderFolder = (folder: Accessor<BookmarkFolder>, depth: number) => {
    const isOpen = () => Boolean(expandedFolders()[folder().id]);
    const children = () => childFolders(folder().id);
    const items = () => bookmarksIn(folder().id);
    return (
      <View style={{ paddingLeft: depth > 0 ? 12 : 0 }} class="gap-0.5">
        <View
          role="button"
          onPress={() => toggleFolder(folder().id)}
          class="h-(--spacing-tab-row) px-2 rounded-[8px] flex-row items-center gap-2 active:bg-field-on-chrome"
        >
          <FolderDisclosure open={isOpen()} />
          <ChromeIcon
            name={isOpen() ? "folderOpen" : "folder"}
            size={15}
            color={theme().inkMuted}
          />
          <Text class="flex-1 text-body text-ink truncate">{folder().title}</Text>
          <Text class="text-micro text-ink-faint">{items().length}</Text>
        </View>
        <If when={isOpen()}>
          <View class="ml-3 pl-1.5 border-l border-hairline-on-chrome gap-0.5">
            <Each of={children()} key={(f) => f.id}>
              {(child) => renderFolder(child, depth + 1)}
            </Each>
            <Each of={items()} key={(b) => b.id}>
              {(bm) => (
                <View
                  role="button"
                  onPress={() => props.onOpenBookmark(bm().id)}
                  class="h-(--spacing-tab-row) px-2 rounded-[8px] flex-row items-center gap-2 active:bg-field-on-chrome"
                >
                  <Favicon url={bm().url} title={bm().title} size={16} />
                  <Text class="flex-1 text-body text-ink truncate">
                    {bm().title || bm().url}
                  </Text>
                </View>
              )}
            </Each>
          </View>
        </If>
      </View>
    );
  };

  return (
    <View class="flex-1 flex-col px-3 pt-2.5 pb-2 gap-2">
      {/* Top nav + address */}
      <View class="gap-2">
        <View class="flex-row items-center gap-1">
          <IconButton
            testID="sidebar-toggle-btn"
            label={t("appearance.collapseSidebar")}
            icon="sidebar"
            onPress={props.onToggleSidebar}
          />
          <Each of={props.toolbar.filter(item => item.visible)} key={item => item.id}>
            {item => {
              switch (item().id) {
                case "back": return <IconButton label={t("common.back")} icon="back" disabled={!props.canGoBack} onPress={props.onBack} />;
                case "forward": return <IconButton label={t("chrome.forward")} icon="forward" disabled={!props.canGoForward} onPress={props.onForward} />;
                case "reload": return <IconButton label={t("chrome.reload")} icon="reload" onPress={props.onReload} />;
                case "split": return <IconButton label={t("chrome.split")} icon="split" onPress={props.onSplit} />;
                default: return null;
              }
            }}
          </Each>
          <View class="flex-1" />
          <IconButton
            testID="sidebar-tabs-overview-btn"
            label={t("tabs.view")}
            icon="tabs"
            onPress={props.onOpenTabOverview}
          />
        </View>
        <If when={props.toolbar.some(item => item.id === "address" && item.visible)}>
          <AddressTrigger url={props.activeUrl} loading={props.activeLoading} privateTab={props.activePrivate}
            onPress={props.onOpenAddress} onReload={props.onReload} />
        </If>
        <If when={props.panels.length}>
          <Scroll class="max-h-[94px]" contentClass="gap-1">
            <Each of={props.panels} key={panel => panel.id}>
              {panel => (
                <View class="flex-row items-center">
                  <View class="flex-1" role="button" onPress={() => props.onPanel(panel().id)}>
                    <Text class="text-body text-ink truncate">{t("chrome.panelLabel", { name: panel().title || panel().url })}</Text>
                  </View>
                  <IconButton icon="close" label={t("chrome.closePanel", { name: panel().title || panel().url })}
                    onPress={() => props.onRemovePanel(panel().id)} />
                </View>
              )}
            </Each>
          </Scroll>
        </If>
      </View>

      <If when={props.panels.find(panel => panel.id === props.panelId)}>
        {panel => (
          <View class="absolute inset-0 z-20 bg-surface flex-col">
            <UiButton label={t("chrome.panelLibrary")} onPress={() => props.onPanel(null)} />
            <BrowserSurface tabId={panel().id} initialUrl={panel().url} privateTab={!!panel().private} workspaceId={panel().workspaceId} active canEdgeBack={false} canEdgeForward={false}
              refreshAccentColor={theme().accentStrong} refreshSurfaceColor={theme().surfaceElevated}
              onNavigation={props.onPanelNavigation} class="flex-1" />
          </View>
        )}
      </If>
      <If when={props.favorites.length > 0}>
        <View class="flex-row flex-wrap gap-1.5 py-0.5">
          <Each of={props.favorites} key={(tab) => tab.id}>
            {(tab) => (
              <View
                role="button"
                onPress={() => props.onSelectTab(tab().id)}
                onLongPress={() => props.onTabMenu(tab())}
                class={`w-[31%] h-(--spacing-favorite) rounded-[10px] items-center justify-center border active:opacity-70 ${props.activeTabId === tab().id ? "bg-pill border-transparent" : "bg-field-on-chrome border-transparent"}`}
              >
                <Favicon url={tab().url} title={tab().customTitle || tab().title} size={20} />
              </View>
            )}
          </Each>
        </View>
      </If>

      {/* Main scrollable tabs & bookmarks */}
      <Scroll class="flex-1" contentClass="gap-1 pb-2">
        {/* Space header */}
        <View
          role="button"
          testID="space-header-btn"
          onPress={props.onOpenSpaces}
          class="min-h-(--spacing-space-header) px-2 gap-1.5 flex-row items-center rounded-[8px] active:bg-field-on-chrome"
        >
          <ChromeIcon name="space" size={14} color={theme().inkFaint} />
          <Text class="flex-1 text-[11px] font-semibold text-ink-faint truncate">
            {props.workspace?.name ?? "Space"}
          </Text>
          <If when={props.ordinaryTabs.length > 0}>
            <View
              role="button"
              onPress={props.onClearUnpinned}
              class="px-1.5 py-0.5 rounded-[5px] active:bg-pill"
            >
              <Text class="text-micro font-semibold text-ink-faint">
                {t("common.clear")}
              </Text>
            </View>
          </If>
        </View>

        {/* Pinned tabs */}
        <Each of={props.pinnedTabs} key={(tab) => tab.id}>
          {(tab) => (
            <View
              role="button"
              onPress={() => props.onSelectTab(tab().id)}
              onLongPress={() => props.onTabMenu(tab())}
              class={`h-(--spacing-tab-row) px-2 rounded-[8px] flex-row items-center gap-2 ${props.activeTabId === tab().id ? "bg-pill" : "active:bg-field-on-chrome"}`}
            >
              <Favicon url={tab().url} title={tabLabel(tab())} size={17} />
              <Text class="flex-1 text-body text-ink truncate">
                {tabLabel(tab())}
              </Text>
              <ChromeIcon name="pin" size={11} color={theme().inkFaint} />
            </View>
          )}
        </Each>

        {/* Bookmark folders & root bookmarks */}
        <Each of={rootFolders()} key={(f) => f.id}>
          {(folder) => renderFolder(folder, 0)}
        </Each>
        <Each of={bookmarksIn("")} key={(b) => b.id}>
          {(bm) => (
            <View
              role="button"
              onPress={() => props.onOpenBookmark(bm().id)}
              class="h-(--spacing-tab-row) px-2 rounded-[8px] flex-row items-center gap-2 active:bg-field-on-chrome"
            >
              <Favicon url={bm().url} title={bm().title} size={17} />
              <Text class="flex-1 text-body text-ink truncate">
                {bm().title || bm().url}
              </Text>
            </View>
          )}
        </Each>

        {/* Saved split groups */}
        <Each of={props.splitGroups} key={(g) => g.id}>
          {(group) => (
            <View
              role="button"
              onPress={() => props.onOpenSplitGroup(group())}
              class="h-(--spacing-tab-row) px-2 rounded-[8px] flex-row items-center gap-2 active:bg-field-on-chrome"
            >
              <ChromeIcon name="split" size={15} color={theme().inkMuted} />
              <Text class="flex-1 text-body text-ink truncate">
                {group().name}
              </Text>
            </View>
          )}
        </Each>

        <Separator class="h-[1px] bg-hairline-on-chrome mx-1 my-1" />

        {/* New tab button */}
        <View
          testID="sidebar-new-tab"
          role="button"
          onPress={() => props.onNewTab(false)}
          class="h-(--spacing-tab-row) px-2 rounded-[8px] flex-row items-center gap-2 active:bg-field-on-chrome"
        >
          <ChromeIcon name="plus" size={15} color={theme().inkMuted} />
          <Text class="text-body font-medium text-ink-muted">
            {t("chrome.newTab")}
          </Text>
        </View>

        {/* Today's ordinary tabs */}
        <Each of={props.ordinaryTabs} key={(tab) => tab.id}>
          {(tab, index) => (
            <View
              testID={`tab-row-${tab().id}`}
              role="button"
              onPress={() => props.onSelectTab(tab().id)}
              onLongPress={() => props.onTabMenu(tab())}
              class={`h-(--spacing-tab-row) pl-2 pr-1 rounded-[8px] flex-row items-center gap-2 ${props.activeTabId === tab().id ? "bg-pill" : "active:bg-field-on-chrome"}`}
            >
              <View {...reorderHandle(tab)} testID={`drag-tab-${index()}`} class="w-[24px] h-full justify-center items-center">
                <Text class="text-ink-muted">{dragTarget() === tab().id ? "→" : "⠿"}</Text>
              </View>
              <Favicon url={tab().url} title={tabLabel(tab())} size={17} />
              <Text class="flex-1 text-body text-ink truncate">
                {tabLabel(tab())}
              </Text>
              <IconButton
                label={t("chrome.closeTab")}
                icon="close"
                size={24}
                iconSize={12}
                onPress={() => props.onCloseTab(tab().id)}
              />
            </View>
          )}
        </Each>

        {/* Archived tabs disclosure */}
        <If when={props.archivedTabs.length > 0}>
          <View class="mt-1 gap-0.5">
            <View
              role="button"
              onPress={() => archivedOpen.update((v) => !v)}
              class="min-h-[30px] px-2 flex-row items-center gap-1.5 rounded-[8px] active:bg-field-on-chrome"
            >
              <FolderDisclosure open={archivedOpen()} />
              <Text class="flex-1 text-small font-medium text-ink-faint">
                {t("tabs.archived", { count: props.archivedTabs.length })}
              </Text>
              <Badge>{props.archivedTabs.length}</Badge>
            </View>
            <If when={archivedOpen()}>
              <Each of={props.archivedTabs} key={(tab) => tab.id}>
                {(tab) => (
                  <View
                    role="button"
                    onPress={() => props.onSelectTab(tab().id)}
                    class="h-(--spacing-tab-row) pl-4 pr-1 rounded-[8px] flex-row items-center gap-2 opacity-75 active:bg-field-on-chrome"
                  >
                    <Favicon url={tab().url} title={tab().title} size={16} />
                    <Text class="flex-1 text-body text-ink-muted truncate">
                      {tab().customTitle || tab().title || tab().url}
                    </Text>
                    <IconButton
                      label={t("chrome.closeTab")}
                      icon="close"
                      size={24}
                      iconSize={12}
                      onPress={() => props.onCloseTab(tab().id)}
                    />
                  </View>
                )}
              </Each>
            </If>
          </View>
        </If>

        {/* Private tabs section */}
        <View class="mt-2 gap-0.5">
          <View class="min-h-[28px] pl-2 pr-1 flex-row items-center gap-1.5">
            <ChromeIcon name="private" size={13} color={theme().inkFaint} />
            <Text class="flex-1 text-small font-medium text-ink-faint">
              {t("chrome.privateTabs")}
            </Text>
            <IconButton
              testID="sidebar-new-private-tab"
              label={t("chrome.privateNewTab")}
              icon="plus"
              size={26}
              iconSize={13}
              onPress={() => props.onNewTab(true)}
            />
          </View>
          <Each of={props.privateTabs} key={(tab) => tab.id}>
            {(tab) => (
              <View
                testID={`private-row-${tab().id}`}
                role="button"
                onPress={() => props.onSelectTab(tab().id)}
                onLongPress={() => props.onTabMenu(tab())}
                class={`h-(--spacing-tab-row) pl-2 pr-1 rounded-[8px] flex-row items-center gap-2 ${props.activeTabId === tab().id ? "bg-pill" : "active:bg-field-on-chrome"}`}
              >
                <Favicon url={tab().url} title={tab().title} size={17} privateTab />
                <Text class="flex-1 text-body text-ink truncate">
                  {tab().title || tab().url}
                </Text>
                <IconButton
                  label={t("chrome.closeTab")}
                  icon="close"
                  size={24}
                  iconSize={12}
                  onPress={() => props.onCloseTab(tab().id)}
                />
              </View>
            )}
          </Each>
        </View>
      </Scroll>

      {/* Bottom Space switcher rail + Settings */}
      <View class="flex-row items-center gap-1 pt-1.5 border-t border-hairline-on-chrome">
        <Scroll horizontal class="flex-1" contentClass="flex-row items-center gap-1">
          <Each of={props.workspaces} key={(ws) => ws.id}>
            {(ws) => (
              <View
                role="button"
                accessibilityLabel={ws().name}
                onPress={() => props.onSelectWorkspace(ws().id)}
                class={`w-[28px] h-[28px] rounded-full items-center justify-center ${props.workspace?.id === ws().id ? "bg-pill" : "active:bg-field-on-chrome"}`}
              >
                <View
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 5,
                    backgroundColor: ws().color || theme().accent,
                  }}
                />
              </View>
            )}
          </Each>
        </Scroll>
        <IconButton
          testID="sidebar-settings-btn"
          label={t("chrome.settings")}
          icon="settings"
          size={32}
          iconSize={15}
          onPress={props.onOpenSettings}
        />
      </View>
    </View>
  );
}

export function SidebarRail(props: {
  tabs: readonly Tab[];
  favorites: readonly Tab[];
  activeTabId: string | null;
  onExpand: () => void;
  onNewTab: () => void;
  onSelectTab: (tabId: string) => void;
  onOpenSettings: () => void;
}) {
  const { t } = useI18n();
  return (
    <View class="flex-1 flex-col items-center px-1 pt-2.5 pb-2 gap-1.5">
      <IconButton
        testID="rail-expand-btn"
        label={t("appearance.expandSidebar")}
        icon="sidebar"
        onPress={props.onExpand}
      />
      <IconButton
        testID="rail-new-tab-btn"
        label={t("chrome.newTab")}
        icon="plus"
        onPress={props.onNewTab}
      />
      <Separator class="w-[24px] h-[1px] bg-hairline-on-chrome my-0.5" />
      <Scroll class="flex-1 w-full" contentClass="items-center gap-1 pb-2">
        <Each of={[...props.favorites, ...props.tabs]} key={(tab) => tab.id}>
          {(tab) => (
            <View
              role="button"
              onPress={() => props.onSelectTab(tab().id)}
              class={`w-[36px] h-(--spacing-rail-item) rounded-[9px] items-center justify-center ${props.activeTabId === tab().id ? "bg-pill" : "active:bg-field-on-chrome"}`}
            >
              <Favicon
                url={tab().url}
                title={tab().customTitle || tab().title}
                size={20}
                privateTab={Boolean(tab().private)}
              />
            </View>
          )}
        </Each>
      </Scroll>
      <IconButton
        label={t("chrome.settings")}
        icon="settings"
        onPress={props.onOpenSettings}
      />
    </View>
  );
}

export function TabOverview(props: {
  open: boolean;
  tabs: readonly Tab[];
  archivedTabs: readonly Tab[];
  activeTabId: string | null;
  viewMode: TabView;
  workspaces: readonly Workspace[];
  onMoveTabs: (ids: string[], workspaceId: string) => void;
  onSetViewMode: (view: TabView) => void;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onNewTab: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const query = signal("");

  const selected = signal<string[] | null>(null);
  const chosen = () => props.tabs.filter(tab => selected()?.includes(tab.id));
  effect(() => { if (!props.open) selected.set(null); });
  const filtered = (list: readonly Tab[]) => {
    const q = query().trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (tab) =>
        (tab.customTitle || tab.title || "").toLowerCase().includes(q) ||
        tab.url.toLowerCase().includes(q)
    );
  };

  return (
    <ModalOverlay open={props.open} onClose={props.onClose}>
      <DialogCard variant="wide" class="p-4 gap-3">
        <DialogHeader
          title={
            <Text class="text-title font-bold text-ink">{t("tabs.view")}</Text>
          }
          closeLabel={t("common.close")}
          onClose={props.onClose}
        >
          <View class="flex-row items-center gap-1.5">
            <UiButton testID="select-tabs" label={t(selected() ? "common.cancel" : "chrome.selectTabs")}
              onPress={() => selected.set(selected() ? null : [])} />
            <UiButton
              label={props.viewMode === "grid" ? t("tabs.list") : t("tabs.grid")}
              onPress={() =>
                props.onSetViewMode(props.viewMode === "grid" ? "list" : "grid")
              }
            />
            <UiButton
              label={t("chrome.newTab")}
              icon="plus"
              variant="primary"
              onPress={() => {
                props.onClose();
                props.onNewTab();
              }}
            />
          </View>
        </DialogHeader>

        <Input
          value={query()}
          placeholder={t("settings.search")}
          onChange={({ value }) => query.set(value)}
          class="h-[40px] rounded-field bg-sunken px-3 text-body text-ink border border-hairline"
        />

        <If when={selected()}>
          <View class="flex-row flex-wrap items-center gap-2">
            <Text class="text-body text-ink">{t("chrome.selectionCount", { count: chosen().length })}</Text>
            <UiButton label={t("chrome.selectionClose")} variant="destructive" disabled={!chosen().length} onPress={() => {
              const tabs = chosen();
              selected.set(null);
              for (const tab of tabs) props.onCloseTab(tab.id);
            }} />
            <Each of={props.workspaces.filter(ws => chosen().length && chosen().every(tab => !tab.private && !tab.favorite && tab.workspaceId !== ws.id))} key={ws => ws.id}>
              {ws => <UiButton label={`${t("chrome.selectionMove")} · ${ws().name}`} onPress={() => {
                props.onMoveTabs(chosen().map(tab => tab.id), ws().id);
                selected.set(null);
              }} />}
            </Each>
          </View>
        </If>
        <Scroll class="flex-1" contentClass="gap-3 pb-3">
          <View
            class={
              props.viewMode === "grid"
                ? "flex-row flex-wrap gap-2.5"
                : "flex-col gap-1.5"
            }
          >
            <Each of={filtered(props.tabs)} key={(tab) => tab.id}>
              {(tab) => (
                <View
                  role="button"
                  testID={`overview-${tab().id}`}
                  onPress={() => {
                    const ids = selected();
                    if (ids) {
                      selected.set(ids.includes(tab().id) ? ids.filter(id => id !== tab().id) : [...ids, tab().id]);
                      return;
                    }
                    props.onClose();
                    props.onSelectTab(tab().id);
                  }}
                  class={`${props.viewMode === "grid" ? "w-[48%] min-h-[82px] p-3 flex-col justify-between" : "w-full min-h-[46px] px-3 py-2 flex-row items-center"} rounded-tile border gap-2 ${(selected()?.includes(tab().id) ?? (props.activeTabId === tab().id)) ? "bg-sunken-strong border-accent-strong" : "bg-sunken border-hairline"}`}
                >
                  <View class="flex-row items-center gap-2 flex-1">
                    <Favicon
                      url={tab().url}
                      title={tab().customTitle || tab().title}
                      size={18}
                      privateTab={Boolean(tab().private)}
                    />
                    <View class="flex-1">
                      <Text class="text-body font-semibold text-ink truncate">
                        {tab().customTitle || tab().title || tab().url}
                      </Text>
                      <Text class="text-small text-ink-faint truncate">
                        {tab().url}
                      </Text>
                    </View>
                  </View>
                  <IconButton
                    label={t("chrome.closeTab")}
                    icon="close"
                    size={28}
                    iconSize={13}
                    onPress={() => props.onCloseTab(tab().id)}
                  />
                </View>
              )}
            </Each>
          </View>

          <If when={filtered(props.archivedTabs).length > 0}>
            <View class="gap-1.5 pt-2 border-t border-hairline">
              <Text class="text-small font-semibold text-ink-faint">
                {t("tabs.archived", { count: filtered(props.archivedTabs).length })}
              </Text>
              <Each of={filtered(props.archivedTabs)} key={(tab) => tab.id}>
                {(tab) => (
                  <View
                    role="button"
                    onPress={() => {
                      props.onClose();
                      props.onSelectTab(tab().id);
                    }}
                    class="min-h-[44px] px-3 py-2 rounded-control bg-sunken border border-hairline flex-row items-center gap-2"
                  >
                    <Favicon url={tab().url} title={tab().title} size={16} />
                    <Text class="flex-1 text-body text-ink-muted truncate">
                      {tab().customTitle || tab().title || tab().url}
                    </Text>
                  </View>
                )}
              </Each>
            </View>
          </If>
        </Scroll>
      </DialogCard>
    </ModalOverlay>
  );
}

export function SpaceSwitcherDialog(props: {
  open: boolean;
  workspaces: readonly Workspace[];
  activeWorkspaceId: string;
  spacePalettes: Record<string, SpaceStyle> | undefined;
  onSelect: (id: string) => void;
  onCreate: (name: string) => void;
  onRename: (id: string, name: string) => void;
  onReorder: (id: string, index: number) => void;
  onRemove: (id: string) => void;
  onSetPalette: (id: string, style: SpaceStyle | null) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const newName = signal("");
  const renamingId = signal<string | null>(null);
  const renameDraft = signal("");
  const coloringId = signal<string | null>(null);

  return (
    <ModalOverlay open={props.open} onClose={props.onClose}>
      <DialogCard variant="dialog">
        <DialogHeader
          title={<Text class="text-title font-bold text-ink">{t("dialog.spaces")}</Text>}
          closeLabel={t("common.close")}
          onClose={props.onClose}
        />

        <View class="flex-row gap-2">
          <Input
            testID="space-create-input"
            value={newName()}
            placeholder={t("dialog.newSpace")}
            onChange={({ value }) => newName.set(value)}
            onSubmit={() => {
              const name = newName().trim();
              if (!name) return;
              props.onCreate(name);
              newName.set("");
            }}
            class="flex-1 h-[40px] rounded-control bg-sunken px-3 text-body text-ink border border-hairline"
          />
          <UiButton
            testID="space-create-btn"
            label={t("dialog.newSpace")}
            variant="primary"
            onPress={() => {
              const name = newName().trim();
              if (!name) return;
              props.onCreate(name);
              newName.set("");
            }}
          />
        </View>

        <Scroll class="max-h-[340px]" contentClass="gap-1.5">
          <Each of={props.workspaces} key={(ws) => ws.id}>
            {(ws, index) => (
              <View class="rounded-control border border-hairline bg-sunken p-2.5 gap-2">
                <View class="flex-row items-center gap-2">
                  <View
                    style={{
                      width: 16,
                      height: 16,
                      borderRadius: 8,
                      backgroundColor: (() => {
                        const style = props.spacePalettes?.[ws().id];
                        if (style && "hue" in style) return spacePaletteColor(style);
                        return ws().color || "#7a7099";
                      })(),
                    }}
                  />
                  <View
                    role="button"
                    onPress={() => {
                      props.onSelect(ws().id);
                      props.onClose();
                    }}
                    class="flex-1"
                  >
                    <Text class="text-body-plus font-semibold text-ink truncate">
                      {ws().name}
                    </Text>
                  </View>
                  <If when={ws().id === props.activeWorkspaceId}>
                    <Badge tone="accent">{t("common.selected")}</Badge>
                  </If>
                  <If when={props.workspaces.length > 1}>
                    <UiButton label="↑" disabled={index() === 0} onPress={() => props.onReorder(ws().id, index() - 1)} />
                    <UiButton label="↓" disabled={index() === props.workspaces.length - 1} onPress={() => props.onReorder(ws().id, index() + 1)} />
                  </If>
                  <IconButton
                    label={t("spaceColor.title")}
                    icon="star"
                    size={30}
                    iconSize={14}
                    onPress={() =>
                      coloringId.set(coloringId() === ws().id ? null : ws().id)
                    }
                  />
                  <IconButton
                    label={t("dialog.renameSpace")}
                    icon="edit"
                    size={30}
                    iconSize={14}
                    onPress={() => {
                      renamingId.set(ws().id);
                      renameDraft.set(ws().name);
                    }}
                  />
                  <If when={props.workspaces.length > 1}>
                    <IconButton
                      label={t("dialog.deleteSpace")}
                      icon="trash"
                      size={30}
                      iconSize={14}
                      onPress={() => props.onRemove(ws().id)}
                    />
                  </If>
                </View>

                <If when={renamingId() === ws().id}>
                  <View class="flex-row gap-2">
                    <Input
                      value={renameDraft()}
                      onChange={({ value }) => renameDraft.set(value)}
                      onSubmit={() => {
                        const name = renameDraft().trim();
                        if (name) props.onRename(ws().id, name);
                        renamingId.set(null);
                      }}
                      class="flex-1 h-[36px] rounded-control bg-surface-elevated px-2.5 text-body text-ink border border-hairline"
                    />
                    <UiButton
                      label={t("common.save")}
                      variant="primary"
                      onPress={() => {
                        const name = renameDraft().trim();
                        if (name) props.onRename(ws().id, name);
                        renamingId.set(null);
                      }}
                    />
                  </View>
                </If>

                <If when={coloringId() === ws().id}>
                  <View class="flex-row flex-wrap items-center gap-2 pt-1">
                    <Each of={WORKSPACE_PALETTE} key={(hex) => hex}>
                      {(hex) => (
                        <View
                          role="button"
                          onPress={() => {
                            const base = initialSpacePalette(hex());
                            props.onSetPalette(ws().id, base);
                          }}
                          style={{
                            width: 26,
                            height: 26,
                            borderRadius: 13,
                            backgroundColor: hex(),
                          }}
                          class="border border-hairline active:opacity-70"
                        />
                      )}
                    </Each>
                    <UiButton
                      label={t("spaceColor.default")}
                      variant="ghost"
                      onPress={() => props.onSetPalette(ws().id, null)}
                    />
                  </View>
                </If>
              </View>
            )}
          </Each>
        </Scroll>
      </DialogCard>
    </ModalOverlay>
  );
}
