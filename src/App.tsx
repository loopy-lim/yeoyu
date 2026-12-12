import "@styles/global.css";
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  FlatList,
  Switch,
  DeviceEventEmitter,
  Platform,
  Animated,
  AppState,
  BackHandler,
  Keyboard,
  PanResponder,
  PixelRatio,
  useWindowDimensions,
  useColorScheme,
} from "react-native";
import {
  SafeAreaProvider,
  SafeAreaView as NativeSafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import NativeSurface, {
  Commands,
  type Navigation,
} from "@modules/browser-surface/src/BrowserSurfaceNativeComponent";
import { controller } from "@/app/lib/controllerRuntime";
import { focusBrowserWindow } from "@/domains/windows/lib/browserFocus";
import { useBrowserPreferences } from "@/app/hooks/useBrowserPreferences";
import { useBrowserWorkflows } from "@/app/hooks/useBrowserWorkflows";
import { usePictureInPicture } from "@/domains/media/hooks/usePictureInPicture";
import { useExternalPictureInPicture } from "@/domains/media/hooks/useExternalPictureInPicture";
import { useExternalPipReturnLayout } from "@/domains/media/hooks/useExternalPipReturnLayout";
import { useContentFullscreen } from "@/domains/media/hooks/useContentFullscreen";
import { usePipLayout, advanceSidebarWindow } from "@/domains/media/hooks/usePipLayout";
import { PictureInPictureSettings } from "@/domains/media/component/PictureInPictureSettings";
import { BrowserToolsPanel } from "@/domains/settings/component/BrowserToolsPanel";
import { BrowserDataPanel } from "@/domains/library/component/BrowserDataPanel";
import { AppearanceSettings } from "@/domains/settings/component/AppearanceSettings";
import { ConsentSettings } from "@/domains/permissions/component/ConsentSettings";
import { SiteSearchSettings } from "@/domains/navigation/component/SiteSearchSettings";
import { ExtensionsSettings } from "@/domains/extensions/component/ExtensionsSettings";
import { ExtensionActionsBar } from "@/domains/extensions/component/ExtensionActionsBar";
import {
  browserExtensions,
  extensionErrorMessage,
  localizeExtensionError,
} from "@/domains/extensions/lib/browserExtensions";
import {
  useExtensionActions,
  type ExtensionToolbarAction,
} from "@/domains/extensions/hooks/browserExtensionActions";
import { SpaceRouteSettings } from "@/domains/settings/component/SpaceRouteSettings";
import { SettingsDialog } from "@/domains/settings/component/SettingsDialog";
import { SettingsRow } from "@/domains/settings/component/SettingsRow";
import { SafeInsetsContext } from "@/shared/ui/lib/safeInsetsContext";
import { I18nContext, useI18n } from "@/shared/i18n/component/i18nContext";
import { josaRo, resolveLanguage, translate, type TranslationKey } from "@/shared/i18n/lib/i18n";
import { useUiPreferencePersistence } from "@/domains/settings/hooks/useUiPreferencePersistence";
import { useWindowTabs } from "@/domains/tabs/hooks/useWindowTabs";
import { useInputViewport } from "@/shared/platform/hooks/useInputViewport";
import { BrowserContentMenu } from "@/domains/navigation/component/BrowserContentMenu";
import { retainLiveTabs, updateSitePreference } from "@/app/lib/browserWorkflows";
import { NavigationEventOrder } from "@/domains/navigation/lib/navigationEvents";
import { NEW_TAB_URL } from "@/domains/tabs/constants/tabDefaults";
import { useClosedTabs } from "@/domains/tabs/hooks/useClosedTabs";
import { TabOverview } from "@/domains/tabs/component/TabOverview";
import { useTabArchive } from "@/domains/tabs/hooks/useTabArchive";
import { favicons } from "@/domains/navigation/lib/favicons";
import { platform } from "@/shared/platform/lib/platform";
import { SyncSettingsSection } from "@/domains/sync/component/SyncSettingsSection";
import { SidebarSyncRegion } from "@/domains/sync/component/SidebarSyncRegion";
import { SidebarSyncedTabsRegion } from "@/domains/sync/component/SidebarSyncedTabsRegion";
import { useFirefoxSync } from "@/domains/sync/hooks/useFirefoxSync";
import {
  selectQuickOpenSyncedDevices,
  selectSyncedHistoryDialogRows,
} from "@/domains/sync/query/syncPresentation";
import { history } from "@/domains/navigation/lib/history";
import {
  searchEngineOptions,
  type SuggestionSources,
} from "@/domains/navigation/query/suggestions";
import { CommandRegistry, type ProductCommand } from "@/domains/settings/lib/commandRegistry";
import { KeyboardSettings } from "@/domains/settings/component/KeyboardSettings";
import {
  resolveColorMode,
  resolvePhoneChromeLayout,
  FRAME_PX_MAX,
  FRAME_PX_MIN,
  FRAME_PX_STEP,
  FRAME_SIDES,
  normalizeBoostHost,
  type PermissionKind,
} from "@/domains/settings/lib/uiPreferences";
import { peekToolbar } from "@/domains/settings/lib/toolbar";
import { GridDividers } from "@/domains/workspaces/component/GridDividers";
import { gridPaneStyle } from "@/domains/workspaces/lib/gridGeometry";
import { restoreSavedSplit } from "@/domains/workspaces/lib/savedSplit";
import { paneIds } from "@/domains/workspaces/lib/splitLayout";
import { detachGridPane, gridLayoutFor } from "@/domains/workspaces/lib/gridTabs";
import { littleArcOrphaned } from "@/domains/windows/lib/littleArcLifecycle";
import { permissionKindsFromEvent } from "@/domains/permissions/lib/permissions";
import {
  sitePermissions,
  permissionRequests,
  listenBrowserPermissions,
  initializeBrowserPermissions,
  answerBrowserPermission,
  subscribeSitePermissionChanges,
} from "@/domains/permissions/lib/browserPermissionRuntime";
import { type PermissionChoice } from "@/domains/permissions/lib/permissionRequests";
import type { KeyBinding, SplitGroup, SplitGroupSaveInput } from "@generated/types";
import { DragSource } from "@/domains/workspaces/component/DragSource";
import {
  SidebarLayer,
  SidebarPressable,
  useSidebarActive,
} from "@/domains/workspaces/component/SidebarInteraction";
import { ContextPressable } from "@/domains/workspaces/component/ContextPressable";
import { FrameCoalescer } from "@/shared/ui/lib/FrameCoalescer";
import {
  clampSidebarWidth,
  sidebarSizing,
  SIDEBAR_WIDTH_STEP,
} from "@/domains/workspaces/lib/sidebarSizing";
import { DragLifecycle } from "@/domains/workspaces/lib/dragLifecycle";
import { expandFolderPath, folderDestinations } from "@/domains/workspaces/lib/folderDestinations";
import { registerSurfaceRef } from "@/shared/platform/lib/surfaceRefs";
import { PaneLoadBar } from "@/domains/tabs/component/PaneLoadBar";
import { ChromeIcon, type IconName } from "@/shared/ui/component/ChromeIcon";
import {
  ActionMenu,
  type MenuAnchor,
  type MenuItem,
} from "@/shared/ui/component/ActionMenu";
import {
  activatableTabs,
  bookmarkTabsForSpace,
  libraryItemsForSpace,
  favoriteDropIndex,
  isStalePanelPointer,
  liveSplitLayout,
  sidebarTabMoveIndex,
  sidebarDropChange,
  favoriteMoveIndex,
  sidebarAddressLabel,
  batchCloseTargets,
  clearUnpinnedTargets,
  batchMoveTargets,
  type TileBounds,
} from "@/domains/workspaces/lib/sidebarModel";
import { Overlay, OverlaySheet } from "@/shared/ui/component/Overlay";
import { DialogCard } from "@/shared/ui/component/DialogCard";
import { DialogHeader } from "@/shared/ui/component/DialogHeader";
import { useReducedMotion } from "@/shared/ui/hooks/useReducedMotion";
import {
  useSidebarMotion,
  useSpaceMotion,
  useSplitMotion,
} from "@/domains/workspaces/hooks/useChromeMotion";
import { FolderDisclosure } from "@/shared/ui/component/FolderDisclosure";
import { easing } from "@/shared/ui/lib/motion";
import { appClasses as c } from "@/shared/ui/constants/appStyles";
import { cn } from "@/shared/ui/lib/cn";
import { cva } from "class-variance-authority";
import { controlVariants, rowVariants } from "@/shared/ui/lib/variants";
import { ThemeScope, useTierSizes } from "@/shared/ui/component/ThemeScope";
import { withUniwind } from "uniwind";
import { SpaceColorPicker } from "@/domains/workspaces/component/SpaceColorPicker";
import { RailList } from "@/domains/workspaces/component/RailList";
import type { SpacePalette } from "@/domains/workspaces/lib/spacePalette";
import { TOUCH_TARGET, editedSpaceStyle, initialSpacePalette, spacePaletteColor, motion as motionTokens, phoneSize, resolveTheme, size, space } from "@/shared/ui/constants/theme";
import {
  compactToolbarItems,
  denseVerticalHitSlop,
  hitSlopForTarget,
  iconButtonHitSlop,
  LITTLE_ARC_PORTRAIT_GUTTER,
  littleArcPromoteHitSlop,
  spaceChipHitSlop,
  toolbarLayerHeight,
} from "@/shared/ui/lib/touchTargets";
import { ThemeContext } from "@/shared/ui/lib/themeContext";
import { Favicon } from "@/domains/navigation/component/Favicon";
import {
  SidebarFolderItem,
  SidebarPageMenu,
  SplitSidebarItem,
} from "@/domains/workspaces/component/SidebarCollections";
import {
  findSidebarFolder,
  sidebarPresentation,
  type SidebarFolder,
} from "@/domains/workspaces/query/sidebarPresentation";
import { AddressBox } from "@/domains/navigation/component/AddressBox";
import { suggestionScope } from "@/domains/navigation/query/remoteSuggestions";
import { NewTabPage } from "@/domains/navigation/component/NewTabPage";
import { PaperSurface } from "@/shared/ui/component/PaperSurface";
import { SettingsGroup } from "@/domains/settings/component/kit";
import { AddressTrigger } from "@/domains/navigation/component/AddressTrigger";
import {
  PhoneBottomBar,
  PhoneHybridBar,
  TabSwipePreviewBadge,
  type HybridBarTab,
} from "@/domains/tabs/component/PhoneBottomBar";
import { useToolbarTabSwipe } from "@/domains/tabs/hooks/useToolbarTabSwipe";
import { collectSwipeableTabs } from "@/domains/tabs/query/tabSwipe";
import { FindBar } from "@/domains/navigation/component/FindBar";
import { canToggleReaderMode, deriveReaderStyle } from "@/domains/navigation/lib/readerMode";
import { BoostsDialog } from "@/domains/settings/component/BoostsDialog";
import { HistoryDialog } from "@/domains/navigation/component/HistoryDialog";
import { PermissionDialog } from "@/domains/permissions/component/PermissionDialog";
import { TabContextMenuDialog } from "@/domains/tabs/component/TabContextMenuDialog";
import {
  SpaceSheet,
  SpaceSwitcherDialog,
  type SpaceSwitcherProps,
} from "@/domains/workspaces/component/SpaceSwitcherDialog";
import {
  clampSplitRatio,
  commitSplitDrop,
  dropZoneAt,
  type Bounds,
  type DropZone,
  type SplitLayout,
} from "@/domains/workspaces/lib/splitLayout";

// Custom/native hosts resolve classes before merging measured or animated styles.
const AnimatedView = withUniwind(Animated.View);
const AnimatedPressable = withUniwind(Animated.createAnimatedComponent(Pressable));
const SafeAreaView = withUniwind(NativeSafeAreaView);
const Surface = withUniwind(NativeSurface);

type SurfaceRef = React.ElementRef<typeof Surface>;

import {
  Button as UnikitButton,
  Badge as UnikitBadge,
  Separator as UnikitSeparator,
} from "@unikit-bridge/ui";

const favoriteClasses = cva(c.favorite, {
  variants: { selected: { true: c.favoriteActive } },
});
const paneClasses = cva(c.pane, {
  variants: {
    focused: { true: c.paneFocused },
    fullscreen: { true: c.paneFullscreen },
    hidden: { true: c.hidden },
  },
});

const Button = ({
  label,
  onPress,
  disabled = false,
  variant = "secondary",
  className,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  variant?: "default" | "secondary" | "destructive" | "outline" | "ghost" | "link";
  className?: string;
}) => {
  return (
    <UnikitButton
      variant={variant}
      disabled={disabled}
      accessibilityLabel={label}
      onPress={onPress}
      className={cn(c.actionButton, className)}
    >
      {label}
    </UnikitButton>
  );
};
const IconButton = ({
  label,
  icon,
  onPress,
  disabled = false,
  active = false,
}: {
  label: string;
  icon: IconName;
  onPress: () => void;
  disabled?: boolean;
  active?: boolean;
}) => {
  const sidebarActive = useSidebarActive();
  const iconVisual = useTierSizes().iconButton;
  const [scale] = useState(() => new Animated.Value(1));
  const reduced = useReducedMotion();
  useEffect(() => {
    if (reduced || disabled || !sidebarActive) {
      scale.stopAnimation();
      scale.setValue(1);
    }
    return () => scale.stopAnimation();
  }, [reduced, disabled, sidebarActive, scale]);
  const pressIn = () => {
    if (reduced) return;
    scale.stopAnimation();
    Animated.timing(scale, {
      toValue: motionTokens.press.scale,
      duration: motionTokens.micro,
      easing: easing.standard,
      useNativeDriver: true,
    }).start();
  };
  const pressOut = () => {
    scale.stopAnimation();
    if (reduced) {
      scale.setValue(1);
      return;
    }
    Animated.timing(scale, {
      toValue: 1,
      duration: motionTokens.micro,
      easing: easing.enter,
      useNativeDriver: true,
    }).start();
  };
  return (
    <SidebarPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected: active }}
      disabled={disabled}
      hitSlop={hitSlopForTarget(iconVisual)}
      onPress={onPress}
      onPressIn={pressIn}
      onPressOut={pressOut}
      className={cn(
        controlVariants({ size: "icon", disabled }),
        c.iconButton,
        active && "bg-pill"
      )}
    >
      <AnimatedView style={{ transform: [{ scale }] }}>
        <ChromeIcon
          className={cn("size-[16px]", active && "text-ink")}
          name={icon}
        />
      </AnimatedView>
    </SidebarPressable>
  );
};
// The docked phone bar follows the IME frame-by-frame (the inset tracker
// publishes on WindowInsetsAnimation progress), parking on top of the soft
// keyboard instead of behind it. Zero keeps the resting chrome untouched.
const imeLiftStyle = (keyboardInset: number) =>
  keyboardInset > 0
    ? { transform: [{ translateY: -keyboardInset }] }
    : undefined;
export default function App() {
  return (
    <SafeAreaProvider>
      <BrowserApp />
    </SafeAreaProvider>
  );
}
favicons.attach(
  {
    read: (host) =>
      typeof platform.readFavicon === "function"
        ? platform.readFavicon(host)
        : Promise.resolve(null),
    save: (host, data) =>
      typeof platform.saveFavicon === "function"
        ? platform.saveFavicon(host, data)
        : Promise.resolve(),
    clear: (host) => {
      if (typeof platform.clearFavicon === "function")
        platform.clearFavicon(host);
    },
  },
  (url, options) => fetch(url, options)
);
// Per-site permission decisions persist through the native platform store.
// Browsing history persists through the same native store pattern.
history.attach({
  read: () =>
    typeof platform.readHistory === "function"
      ? platform.readHistory()
      : Promise.resolve(null),
  save: (json) =>
    typeof platform.saveHistory === "function"
      ? platform.saveHistory(json)
      : Promise.resolve(),
});
function BrowserApp() {
  // This owner-confirmed IME geometry bounds input overlays only. The browser
  // canvas and its native Gecko descendants retain their full measured frame.
  const inputViewport = useInputViewport("main");
  const { keyboardInset } = inputViewport;
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot
  );
  const [error, setError] = useState("");
  // Load failures are per tab: a background tab's DNS/security failure must
  // not blame whatever tab is focused. Cleared on the tab's next navigation.
  const [tabErrors, setTabErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [splitLayout, setSplitLayout] = useState<SplitLayout | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string[]>([]);
  const [palette, setPalette] = useState(false);
  const [query, setQuery] = useState("");
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickOpenPresentation, nextQuickOpenPresentation] = useReducer(
    (presentation: number) => presentation + 1,
    0
  );
  const quickOpenInputRef = useRef<React.ComponentRef<typeof TextInput> | null>(
    null
  );
  // Cmd/Ctrl+L reuses the centered dialog to edit the focused pane's URL:
  // the sidebar address field is too small to be comfortable.
  const [quickOpenEdit, setQuickOpenEdit] = useState(false);
  // Touch entry raises the soft keyboard; hardware-shortcut entry keeps it
  // suppressed (the adjustNothing/⌘T IME-flicker guard).
  const [quickOpenSoft, setQuickOpenSoft] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [spaceSwitcher, setSpaceSwitcher] = useState(false);
  const [tabSwitcher, setTabSwitcher] = useState(false);
  const [ctxMenuTabId, setCtxMenuTabId] = useState<string | null>(null);
  const [ctxMenuAnchor, setCtxMenuAnchor] = useState<MenuAnchor | undefined>();
  const [sidebarMenu, setSidebarMenu] = useState<{
    kind:
      | "bookmark"
      | "bookmarkMove"
      | "folder"
      | "folderPages"
      | "split"
      | "create";
    id?: string;
    anchor?: MenuAnchor;
  } | null>(null);
  const [splitPickerTabId, setSplitPickerTabId] = useState<string | null>(null);
  const [newFolderParent, setNewFolderParent] = useState<string | null>(null);
  const newFolderOpen = newFolderParent !== null;
  const closeNewFolder = () => {
    Keyboard.dismiss();
    setNewFolderParent(null);
  };
  const [splitGroupDialog, setSplitGroupDialog] = useState<
    "save" | "manage" | null
  >(null);
  const [splitGroupName, setSplitGroupName] = useState("");
  const [renameTab, setRenameTab] = useState<
    { id: string; value: string } | null
  >(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedTabIds, setSelectedTabIds] = useState<Set<string>>(
    () => new Set()
  );
  const [selectionMoveMenu, setSelectionMoveMenu] = useState(false);
  const pendingSplitSave =
    useRef<Omit<SplitGroupSaveInput, "name"> | null>(
      null
    );
  const openTabMenu = (id: string, x: number, y: number) => {
    setCtxMenuTabId(id);
    setCtxMenuAnchor(x || y ? { x, y } : undefined);
  };
  const [findTab, setFindTab] = useState<string | null>(null);
  const [findResult, setFindResult] = useState<{
    current: number;
    total: number;
  } | null>(null);
  const [keys, setKeys] = useState(false);
  const [settings, setSettings] = useState(false);
  const [settingsSection, setSettingsSection] = useState<string | null>(null);
  const [settingsQuery, setSettingsQuery] = useState("");
  const [boostsOpen, setBoostsOpen] = useState(false);
  const [bookmarkManager, setBookmarkManager] = useState(false);
  const [bookmarkEditing, setBookmarkEditing] = useState<string | null>(null);
  const [bookmarkTitle, setBookmarkTitle] = useState("");
  const [bookmarkUrl, setBookmarkUrl] = useState("");
  const [bookmarkFolder, setBookmarkFolder] = useState("");
  const [renamingFolder, setRenamingFolder] = useState<string | null>(null);
  const [folderName, setFolderName] = useState("");
  // Per-site permission requests raised by the native delegates, shown one
  // at a time; further requests queue behind the visible one.
  useEffect(listenBrowserPermissions, []);
  // Bumped when stored rules change so Settings and the native delegate
  // push re-read sitePermissions.
  const [permissionRulesVersion, setPermissionRulesVersion] = useState(0);
  useEffect(
    () =>
      subscribeSitePermissionChanges(() =>
        setPermissionRulesVersion((v) => v + 1)
      ),
    []
  );
  const siteRules = useMemo(
    () => sitePermissions.all(),
    [permissionRulesVersion]
  );
  // Which sidebar bookmark folders are expanded right now.
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(
    new Set()
  );
  const toggleFolder = (id: string) =>
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const { ui, updateUi, uiHydrated, readFailed, setReadFailed, externalLinks } =
    useBrowserPreferences((id, overlay, returnToTabId) => {
      setLinkPreview(null);
      setSplitLayout(null);
      setFocused(id);
      setLittleArcTabId(overlay);
      externalLaunchRef.current = overlay ? { tabId: overlay, returnToTabId } : null;
    });
  const [toolbarPeek, setToolbarPeek] = useState(false);
  const [deviceLocale, setDeviceLocale] = useState("en");
  const language = resolveLanguage(ui.language, deviceLocale);
  const tr = useCallback(
    (key: TranslationKey, values?: Record<string, string | number>) =>
      translate(language, key, values),
    [language]
  );
  useEffect(() => {
    let mounted = true;
    const refresh = () => {
      if (typeof platform.getDeviceLanguage !== "function") return;
      void platform
        .getDeviceLanguage()
        .then((locale) => {
          if (mounted) setDeviceLocale(locale);
        })
        .catch(() => {});
    };
    refresh();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);
  useLayoutEffect(() => {
    if (uiHydrated) controller.setSpaceRoutes(ui.spaceRoutes);
  }, [uiHydrated, ui.spaceRoutes]);
  const currentUi = useRef(ui);
  useLayoutEffect(() => {
    currentUi.current = ui;
  }, [ui]);
  useEffect(() => {
    if (uiHydrated) platform.setAppLanguage?.(ui.language ?? "system");
  }, [ui.language, uiHydrated]);
  const uiPersistence = useUiPreferencePersistence(
    ui,
    uiHydrated,
    setError,
    tr("settings.failedGlobal")
  );
  // The explicit source chooses the base palette, active Space or custom seed.
  const activeWorkspace = state?.workspaces.find(
    (w) => w.id === state.activeWorkspaceId
  );
  const [spaceEdit, setSpaceEdit] = useState<{ id: string; value: SpacePalette } | null>(null);
  const closeSpaces = useCallback(() => { setSpaceSwitcher(false); setSpaceEdit(null); }, []);
  const editingId = spaceEdit?.id;
  useEffect(() => { if (editingId && editingId !== activeWorkspace?.id) closeSpaces(); }, [editingId, activeWorkspace?.id, closeSpaces]);
  const draft = spaceSwitcher && editingId === activeWorkspace?.id ? spaceEdit?.value : undefined;
  const savedPalette = activeWorkspace && ui.spacePalettes?.[activeWorkspace.id];
  const activeStyle = useMemo(
    () => draft ? editedSpaceStyle(draft, savedPalette, activeWorkspace?.color) : savedPalette,
    [draft, savedPalette, activeWorkspace?.color]
  );
  const hasWallpaper = !!activeStyle?.wallpaper;
  const markerColor = (w: { id: string; color?: string }) => {
    const palette = w.id === activeWorkspace?.id ? activeStyle : ui.spacePalettes?.[w.id];
    return palette && "hue" in palette ? spacePaletteColor(palette) : w.color;
  };
  const activeColor = activeWorkspace && markerColor(activeWorkspace);
  const systemColorScheme = useColorScheme();
  const committedTheme = useMemo(
    () =>
      resolveTheme(
        {
          appearance: ui.appearance,
          colorMode: ui.colorMode,
          colorSource: ui.colorSource,
          customColor: ui.customColor,
        },
        activeWorkspace?.color ?? "",
        systemColorScheme,
        savedPalette
      ),
    [
      ui.appearance,
      ui.colorMode,
      ui.colorSource,
      ui.customColor,
      activeWorkspace?.color,
      systemColorScheme, savedPalette,
    ]
  );
  const theme = useMemo(() => draft
    ? resolveTheme(activeStyle && "hue" in activeStyle ? { ...ui, colorSource: "space" } : ui,
        activeWorkspace?.color, systemColorScheme, activeStyle)
    : committedTheme, [draft, committedTheme, ui, activeWorkspace?.color, systemColorScheme, activeStyle]);
  // BrowserApp owns the provider, so useContext here would lag one render
  // behind a theme change; feed the fresh theme straight into the sheet.
  useEffect(() => {
    if (!uiHydrated) return;
    void platform
      .setAppearance?.(
        ui.colorMode ?? "system",
        resolveColorMode(ui.colorMode, systemColorScheme),
        committedTheme.chrome
      )
      .catch((error) => setError(String(error)));
  }, [uiHydrated, ui.colorMode, systemColorScheme, committedTheme.chrome]);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [navigation, setNavigation] = useState<Record<string, Navigation>>({});
  const [navigationOrder] = useState(() => new NavigationEventOrder());
  const panesRef = useRef<React.ElementRef<typeof View>>(null);
  const paneBounds = useRef<Bounds | null>(null);
  type DragPreview = {
    tabId: string;
    title: string;
    zone: DropZone | null;
    targetId: string | null;
    layout: SplitLayout | null;
    reorderIndex: number | null;
    destination?: string;
  };
  const [drag, setDrag] = useState<DragPreview | null>(null);
  const [dragLifecycle] = useState(() => new DragLifecycle<DragPreview>());
  const [ghostOpacity] = useState(() => new Animated.Value(0));
  const [ghostScale] = useState(() => new Animated.Value(0.96));
  const [ghostPosition] = useState(() => new Animated.ValueXY());
  const reducedMotion = useReducedMotion();
  const [dragFrames] = useState(
    () => new FrameCoalescer<{ x: number; y: number }>(() => {})
  );
  const [sidebarFrames] = useState(() => new FrameCoalescer<number>(() => {}));
  const dividerOwner = useRef<SplitLayout | null>(null);
  const [dividerFrames] = useState(
    () => new FrameCoalescer<{ owner: SplitLayout; ratio: number }>(() => {})
  );
  const refs = useRef(new Map<string, SurfaceRef>());
  const [registry] = useState(() => new CommandRegistry());
  const closedTabs = useClosedTabs(state?.workspaces);
  const lastFindQuery = useRef("");
  const pinnedSectionRef = useRef<React.ElementRef<typeof View>>(null);
  const pinnedSectionBounds = useRef<Bounds | null>(null);
  const favoritesRowRef = useRef<React.ElementRef<typeof View>>(null);
  const favoritesRowBounds = useRef<Bounds | null>(null);
  const tabListRef = useRef<React.ElementRef<typeof View>>(null);
  const tabListBounds = useRef<Bounds | null>(null);
  const ordinarySectionRef = useRef<React.ElementRef<typeof View>>(null);
  const ordinarySectionBounds = useRef<Bounds | null>(null);
  const panelSectionRef = useRef<React.ElementRef<typeof View>>(null);
  const panelSectionBounds = useRef<Bounds | null>(null);
  const sidebarRowRefs = useRef(
    new Map<string, React.ElementRef<typeof View>>()
  );
  const sidebarRowBounds = useRef(new Map<string, Bounds>());
  const dropRow = (key: string) => (view: React.ElementRef<typeof View> | null) => {
    if (view) sidebarRowRefs.current.set(key, view);
    else sidebarRowRefs.current.delete(key);
  };
  const sidebarDropActive = useRef(false);
  const sidebarDropEpoch = useRef(0);
  const favoriteLayouts = useRef(new Map<string, TileBounds>());
  const favoriteScrollOffset = useRef(0);
  const sidebarMotion = useSidebarMotion(ui.sidebarCollapsed, reducedMotion);
  const sideP = sidebarMotion.progress;
  const spaceMotion = useSpaceMotion(
    state?.activeWorkspaceId ?? "",
    state?.workspaces.findIndex(
      (workspace) => workspace.id === state.activeWorkspaceId
    ) ?? 0,
    reducedMotion
  );
  const spaceStyle = {
    opacity: spaceMotion.opacity,
    transform: [{ translateX: spaceMotion.offset }],
  };
  const run = (promise: Promise<unknown>) => {
    void promise.catch((e) => setError(String(e)));
  };
  const toggleSidebar = () => {
    haptic("tick");
    exitSelectionMode();
    updateUi({ type: "toggleSidebar" });
  };
  const settingsReturn = useRef<string | null>(null);
  const openSettingsChild = (child: string) => {
    settingsReturn.current = settings ? child : null;
    setSettings(false);
  };
  const closeSettingsChild = (child: string, close: () => void) => {
    close();
    if (settingsReturn.current === child) {
      settingsReturn.current = null;
      setSettings(true);
    }
  };
  const openKeyboard = () => {
    openSettingsChild("keyboard");
    setKeys(true);
  };
  const active = state?.tabs.find((t) => t.id === state.activeTabId);
  const activePrivate = !!active?.private;
  const extensionActions = useExtensionActions(activePrivate);
  const openExtensionAction = (
    action: ExtensionToolbarAction,
    anchor: { x: number; y: number }
  ) => {
    // Native re-checks the active tab and action availability; failures are
    // notices, not crashes, because the engine owns the real state.
    browserExtensions
      ?.openAction(action.id, anchor.x, anchor.y)
      .catch((failure) =>
        flashNotice(
          localizeExtensionError(extensionErrorMessage(failure), language)
        )
      );
  };
  // Memoized: a fresh array identity per render used to invalidate the
  // suggestion-sources memo on every render (including progress ticks).
  const favoriteTabs = useMemo(
    () => state?.tabs.filter((tab) => tab.favorite) ?? [],
    [state?.tabs]
  );
  // Private tabs form their own collection: they render in the dedicated
  // PRIVATE section, never in a Space's ordinary tab list.
  const privateTabs = useMemo(
    () => state?.tabs.filter((tab) => tab.private) ?? [],
    [state?.tabs]
  );
  const spaceBookmarks = useMemo(
    () =>
      libraryItemsForSpace(
        state?.bookmarks ?? [],
        state?.activeWorkspaceId ?? ""
      ),
    [state?.bookmarks, state?.activeWorkspaceId]
  );
  const spaceFolders = useMemo(
    () =>
      libraryItemsForSpace(
        state?.bookmarkFolders ?? [],
        state?.activeWorkspaceId ?? ""
      ),
    [state?.bookmarkFolders, state?.activeWorkspaceId]
  );
  useLayoutEffect(() => {
    // A dialog opened in the previous Space must never edit the new library.
    setSidebarMenu(null);
    setBookmarkManager(false);
    setNewFolderParent(null);
    setBookmarkEditing(null);
    setBookmarkTitle("");
    setBookmarkUrl("");
    setBookmarkFolder("");
    setRenamingFolder(null);
    setFolderName("");
  }, [state?.activeWorkspaceId]);
  const bookmarkTabs = useMemo(
    () =>
      bookmarkTabsForSpace(state?.tabs ?? [], state?.activeWorkspaceId ?? ""),
    [state?.tabs, state?.activeWorkspaceId]
  );
  const [historyVersion, setHistoryVersion] = useState(0);
  useEffect(() => {
    const unsubscribe = history.subscribe(() =>
      setHistoryVersion((v) => v + 1)
    );
    void history.load();
    return unsubscribe;
  }, []);
  const tabLabel = (tab: {
    title: string;
    url: string;
    customTitle?: string;
  }) =>
    tab.url === NEW_TAB_URL
      ? tr("chrome.newTab")
      : tab.customTitle || tab.title || tab.url;
  // The sidebar shows only the domain; the centered editor retains the full URL.
  const displayUrl = sidebarAddressLabel;
  const splitSpace = useRef(state?.activeWorkspaceId);
  useLayoutEffect(() => {
    if (splitSpace.current === state?.activeWorkspaceId) return;
    splitSpace.current = state?.activeWorkspaceId;
    setSplitLayout(null);
    setFocused(state?.activeTabId ?? null);
  }, [state?.activeWorkspaceId, state?.activeTabId]);
  // Splits stay within one browsing mode: a mixed pair never validates, so
  // stale or cross-mode layouts cannot surface private content in a pane.
  const liveCandidateSplit =
    splitSpace.current === state?.activeWorkspaceId
      ? liveSplitLayout(
          splitLayout,
          activatableTabs(state?.tabs, state?.activeWorkspaceId)
        )
      : null;
  const validSplit = (() => {
    if (!liveCandidateSplit) return null;
    const first = state?.tabs.find(
      (tab) => tab.id === liveCandidateSplit.first
    );
    const available = activatableTabs(state?.tabs, state?.activeWorkspaceId);
    return first && paneIds(liveCandidateSplit).every(id => available.some(tab => tab.id === id && !!tab.private === !!first.private))
      ? liveCandidateSplit
      : null;
  })();
  const validSplitRef = useRef<SplitLayout | null>(null);
  useLayoutEffect(() => {
    validSplitRef.current = validSplit;
  }, [validSplit]);
  const pipReturnLayout = useExternalPipReturnLayout({
    controller,
    layoutRef: validSplitRef,
    workspaceRef: splitSpace,
    setSplitLayout,
    setFocused,
  });
  const splitRestoreToken = pipReturnLayout.settleTokenFor(
    validSplit,
    state?.activeWorkspaceId
  );
  const splitOpen = !!validSplit;
  const splitMotion = useSplitMotion(
    validSplit,
    state?.activeWorkspaceId ?? "",
    focused ?? state?.activeTabId,
    reducedMotion,
    splitRestoreToken
  );
  useLayoutEffect(() => {
    pipReturnLayout.didCommitSplit(
      validSplit,
      state?.activeWorkspaceId,
      splitRestoreToken
    );
  }, [
    pipReturnLayout,
    validSplit,
    state?.activeWorkspaceId,
    splitRestoreToken,
  ]);
  const splitP = splitMotion.progress;
  const liveRenderSplit = liveSplitLayout(
    splitMotion.layout,
    state?.tabs ?? []
  );
  const liveFirst = liveRenderSplit
    ? state?.tabs.find((t) => t.id === liveRenderSplit.first)
    : active;
  const liveSecond = liveRenderSplit
    ? state?.tabs.find((t) => t.id === liveRenderSplit.second)
    : undefined;
  const liveGridTabs = (liveRenderSplit?.gridTail ?? []).flatMap(id => state?.tabs.find(tab =>
    tab.id === id && !tab.panel && !tab.suspended && !!tab.private === !!liveFirst?.private &&
    (tab.favorite || tab.workspaceId === state.activeWorkspaceId)
  ) ?? []);
  const livePaneIds = [liveFirst?.id, liveSecond?.id, ...liveGridTabs.map(tab => tab.id)];
  const liveTarget =
    focused && livePaneIds.includes(focused) ? focused : liveFirst?.id;
  const fullscreenPaneIds = useMemo(
    () => (validSplit ? paneIds(validSplit) : [active?.id]),
    [validSplit?.first, validSplit?.second, validSplit?.gridTail, active?.id]
  );
  const fullscreen = useContentFullscreen({
    navigation,
    visibleTabIds: fullscreenPaneIds,
    focusedTabId: liveTarget,
    exit: platform.exitContentFullscreen,
  });
  const haptic = (kind: "tick" | "click") => {
    if (typeof platform.haptic === "function") platform.haptic(kind);
  };
  const flashNotice = (message: string) => {
    setNotice(message);
    // Cancel the previous timer so consecutive notices each get their full
    // lifetime instead of being cleared by an earlier timeout.
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(""), 4000);
  };
  const [littleArcTabId, setLittleArcTabId] = useState<string | null>(null);
  const externalLaunchRef = useRef<{ tabId: string; returnToTabId?: string } | null>(null);
  const [linkPreview, setLinkPreview] = useState<{ source: string; preview: string } | null>(null);
  const littleArcTranslateY = useRef(new Animated.Value(0)).current;
  const littleArcOpacity = useRef(new Animated.Value(1)).current;
  const contentOpacity = useMemo(
    () => Animated.multiply(spaceMotion.opacity, littleArcOpacity),
    [spaceMotion.opacity, littleArcOpacity]
  );
  const littleArcHeaderCollapsed = useRef(new Animated.Value(0)).current;
  const [littleArcHeaderHidden, setLittleArcHeaderHidden] = useState(false);
  const littleArcHeaderHiddenRef = useRef(false);
  useEffect(() => {
    if (Platform.OS === "android") {
      platform.setWindowTranslucent?.(!!littleArcTabId);
    }
    if (!littleArcTabId) {
      littleArcTranslateY.setValue(0);
      littleArcOpacity.setValue(1);
    } else {
      littleArcTranslateY.setValue(40);
      littleArcOpacity.setValue(0);
      littleArcHeaderCollapsed.setValue(0);
      littleArcHeaderHiddenRef.current = false;
      setLittleArcHeaderHidden(false);
      Animated.parallel([
        Animated.spring(littleArcTranslateY, {
          toValue: 0,
          bounciness: 4,
          speed: 14,
          useNativeDriver: true,
        }),
        Animated.timing(littleArcOpacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [littleArcHeaderCollapsed, littleArcOpacity, littleArcTabId, littleArcTranslateY]);
  // Crash recovery: a session that died with the Little Arc open reopens the
  // overlay for its temporary tab on boot instead of leaking the tab into the
  // sidebar. Runs once, after the snapshot restores the tab list.
  const littleArcRestoreRef = useRef(false);
  useEffect(() => {
    if (littleArcRestoreRef.current) return;
    // Two async sources gate the one-shot: `state?.tabs` is the session
    // snapshot, `uiHydrated` is the preferences read. Consuming the flag
    // before hydration would read the default (marker-less) ui and skip
    // the overlay forever.
    if (!uiHydrated || !state?.tabs) return;
    littleArcRestoreRef.current = true;
    const id = ui.littleArcActiveTabId;
    if (!id || littleArcTabId) return;
    const tab = state.tabs.find(
      (item) => item.id === id && !item.favorite && !item.pinned
    );
    if (tab) {
      // A restored session has no calling app to hand back to: closing the
      // card must reveal the main browser, never move the task to back.
      setFocused(tab.id);
      setLittleArcTabId(tab.id);
      // The engine still holds whatever tab was active when the session
      // died; activate the overlay tab or the translucent window would
      // surface the wrong session beneath the card.
      run(controller.activate(tab.id, [tab.id]));
    } else {
      updateUi({ type: "setLittleArcActiveTab", id: null });
    }
  }, [
    state,
    ui.littleArcActiveTabId,
    littleArcTabId,
    uiHydrated,
    updateUi,
    run,
  ]);
  const browser = useBrowserWorkflows({
    ...externalLinks,
    onError: setError,
    onNotice: flashNotice,
    onCommand: (command) => registry.execute(command),
    canPreviewTab: id => fullscreenPaneIds.includes(id),
    onContentTab: (snapshot, sourceId, mode) => {
      const id = snapshot.activeTabId ?? null;
      const previewId = mode === "preview" ? id : null;
      setLinkPreview(previewId ? { source: sourceId, preview: previewId } : null);
      externalLaunchRef.current = null;
      setLittleArcTabId(previewId);
      updateUi({ type: "setLittleArcActiveTab", id: previewId });
      setSplitLayout(mode === "split" && id && snapshot.tabs.some(tab => tab.id === sourceId && !tab.suspended)
        ? commitSplitDrop(null, id, sourceId, "right") : null);
      setFocused(id);
    },
    onExternalHandoff: (tabId) => {
      // A Little Arc page that left for another app (OAuth return, mailto:)
      // finished its job: dismiss the card and its temporary tab.
      if (littleArcTabId && tabId === littleArcTabId) closeLittleArc();
    },
  });
  useEffect(() => {
    if (!browser.ready) return;
    platform.configureReaderStyle?.(
      JSON.stringify(
        deriveReaderStyle(
          committedTheme,
          browser.config?.textScale,
          tr("reader.readTimeFormat")
        )
      )
    );
  }, [browser.ready, committedTheme, browser.config?.textScale, tr]);
  // Tabs hosted in secondary OS windows. They stay in the global session;
  // tapping one in the sidebar closes its window and reveals it here.
  const {
    tabs: windowedTabs,
    ref: windowedTabsRef,
    loaded: windowTabsLoaded,
  } = useWindowTabs(browser.ready);
  const getPermissionRequest = useCallback(
    () =>
      windowTabsLoaded
        ? permissionRequests.getSnapshotFor(
            (request) => !windowedTabs.includes(request.tabId)
          )
        : null,
    [windowedTabs, windowTabsLoaded]
  );
  const permissionRequest = useSyncExternalStore(
    permissionRequests.subscribe,
    getPermissionRequest
  );
  const overlayOpen =
    quickOpen ||
    palette ||
    bookmarkManager ||
    settings ||
    keys ||
    spaceSwitcher ||
    tabSwitcher ||
    historyOpen ||
    boostsOpen ||
    !!ctxMenuTabId ||
    !!sidebarMenu ||
    !!splitPickerTabId ||
    newFolderOpen;
  // Sheets are siblings of the canvas. Hide only the underlying sidebar/page
  // accessibility tree; in-page find intentionally keeps that tree available.
  const accessibilityBlocking = overlayOpen || !!permissionRequest;
  const pipTab = state?.tabs.find(
    (tab) =>
      tab.id === (fullscreen.tabId ?? liveTarget) &&
      !tab.suspended &&
      tab.url !== NEW_TAB_URL
  );
  const externalPip = useExternalPictureInPicture({
    enabled: uiHydrated && browser.ready && ui.autoPictureInPicture,
    visibleTabIds: fullscreen.tabId ? [fullscreen.tabId] : fullscreenPaneIds,
    blocked: !!permissionRequest || !!browser.context || !browser.ready,
    onState: pipReturnLayout.observeNative,
    onReturn: pipReturnLayout.onReturn,
    onError: setError,
  });
  const externalPipBusy =
    externalPip.state.active ||
    externalPip.state.transitioning ||
    externalPip.state.returnToken !== undefined;
  const pip = usePictureInPicture({
    enabled: uiHydrated && browser.ready && ui.autoPictureInPicture,
    tabId: pipTab?.id ?? null,
    blocked:
      overlayOpen ||
      !!permissionRequest ||
      !!browser.context ||
      !browser.ready ||
      externalPipBusy,
    onError: setError,
  });
  const pipVisible = pip.state.active || pip.state.transitioning;
  const { first, second, gridTabs, target, renderSplit, fullscreenTabId } = usePipLayout(
    {
      first: liveFirst,
      second: liveSecond,
      target: fullscreen.tabId ?? liveTarget,
      gridTabs: liveGridTabs,
      renderSplit: liveRenderSplit,
      fullscreenTabId: fullscreen.tabId,
    },
    pipVisible
  );
  // Keep the exact pane shares after ordinary motion finishes. A PiP return
  // also uses those final dimensions in its first commit.
  const fixedSplitGeometry =
    pipVisible || splitRestoreToken !== undefined || splitMotion.settled;
  const gridActive = gridTabs.length > 0;
  const contentFullscreen = !!fullscreenTabId;
  const isLittleArc = Boolean(
    littleArcTabId &&
      target === littleArcTabId &&
      state?.tabs.some((t) => t.id === littleArcTabId)
  );
  // Marker safety net: the overlay stops rendering the moment focus leaves
  // its tab (workspace switch, extension-driven activation, any path without
  // an explicit clear). This keeps the persisted marker in lockstep with the
  // rendered overlay so crash recovery can never reopen a card whose tab
  // already lives in the main session. Explicit clears on known paths make
  // the dismissal synchronous; this net catches the rest. The decision lives
  // in littleArcOrphaned (littleArcLifecycle.ts) with its PiP-freeze tests.
  useEffect(() => {
    if (
      littleArcOrphaned({
        littleArcTabId,
        target,
        tabs: state?.tabs ?? [],
        pipVisible,
      })
    ) {
      setLittleArcTabId(null);
      updateUi({ type: "setLittleArcActiveTab", id: null });
    }
  }, [littleArcTabId, target, state?.tabs, pipVisible, updateUi]);
  const splitPaneIds = [first?.id, second?.id, ...gridTabs.map(tab => tab.id)];
  const { open: openTabs, archived } = useTabArchive({
    controller, state, days: ui.tabArchiveDays, config: windowTabsLoaded ? browser.config : null,
    panes: validSplit ? fullscreenPaneIds : null, onError: setError,
    target, preview: linkPreview?.source, windowed: windowedTabs, playing, selected: selectedTabIds,
  });
  const suggestionSources = useMemo<SuggestionSources>(
    () => ({
      favorites: favoriteTabs.map(t => ({ id: t.id, url: t.url, title: tabLabel(t) })),
      bookmarks: spaceBookmarks,
      tabs: activatableTabs(openTabs, state?.activeWorkspaceId)
        .filter(t => !t.private)
        .map(t => ({ id: t.id, url: t.url, title: tabLabel(t) })),
      history: history.entries.slice(0, 40),
    }),
    [favoriteTabs, spaceBookmarks, openTabs, state?.activeWorkspaceId, historyVersion, tr]
  );
  const sidebar = useMemo(
    () =>
      sidebarPresentation({
        tabs: openTabs,
        bookmarks: state?.bookmarks ?? [],
        folders: state?.bookmarkFolders ?? [],
        workspaceId: state?.activeWorkspaceId ?? "",
        focusedId: target,
        split: validSplit,
      }),
    [
      openTabs,
      state?.bookmarks,
      state?.bookmarkFolders,
      state?.activeWorkspaceId,
      target,
      validSplit,
    ]
  );
  useLayoutEffect(() => {
    if (sidebarMenu?.kind === "split" && sidebarMenu.id !== sidebar.split?.key)
      setSidebarMenu(null);
    if (
      sidebarMenu?.kind === "folderPages" &&
      (!sidebarMenu.id ||
        !findSidebarFolder(sidebar.folders, sidebarMenu.id))
    )
      setSidebarMenu(null);
  }, [sidebarMenu, sidebar.split?.key, sidebar.folders]);
  const openSplitCollection = (anchor: MenuAnchor) => {
    if (sidebar.split)
      setSidebarMenu({ kind: "split", id: sidebar.split.key, anchor });
  };
  const targetUrl = state?.tabs.find((tab) => tab.id === target)?.url ?? "";
  const addressValue = targetUrl === NEW_TAB_URL ? "" : targetUrl;
  const enterPictureInPicture = () => {
    setSettings(false);
    setSidebarMenu(null);
    void pip.enter().then((result) => {
      if (result && !result.active && !result.transitioning)
        flashNotice(
          !result.allowed ? tr("chrome.pipNotAllowed") : tr("chrome.pipFailed")
        );
    });
  };
  useEffect(() => {
    const live = new Set((state?.tabs ?? []).map((tab) => tab.id));
    navigationOrder.retain(live);
    setNavigation((current) => retainLiveTabs(current, live));
    setTabErrors((current) => retainLiveTabs(current, live));
    setPlaying((current) =>
      current.every((id) => live.has(id))
        ? current
        : current.filter((id) => live.has(id))
    );
  }, [state?.tabs]);
  const invoke = (fn: (ref: SurfaceRef) => void) => {
    const ref = target ? refs.current.get(target) : null;
    if (ref) fn(ref);
  };
  const goBack = () => {
    if (!fullscreen.dismiss(() => false)) invoke(Commands.goBack);
  };
  const goHome = () => {
    exitSelectionMode();
    void platform.goHome().catch((failure) => setError(String(failure)));
  };
  const loadInPane = (id: string, url: string) => {
    const tab = state?.tabs.find(t => t.id === id);
    const destination = tab && !tab.private && controller.routeDestination(url);
    if (destination && destination !== (tab.favorite ? state?.activeWorkspaceId : tab.workspaceId)) {
      createTabAndShow(url);
      return;
    }
    const ref = refs.current.get(id);
    if (ref) {
      Commands.loadUrl(ref, url);
      Commands.focusContent(ref);
    }
  };
  const closingWindows = useRef<Set<string>>(new Set());
  // Send closeWindowForTab exactly once per user action, then hand off.
  // finish() is sent before the bridge resolves, so the caller may activate
  // right away; re-entering the close would flood the dying activity with
  // duplicate finish requests, and retrying through a captured switchTab
  // closure re-read a frozen window list (the popout-killing loop).
  const bringWindowTabHome = (id: string, done: () => void) => {
    if (closingWindows.current.has(id)) return;
    closingWindows.current.add(id);
    haptic("tick");
    void platform
      .closeWindowForTab?.(id)
      .catch(() => {})
      .finally(() => {
        closingWindows.current.delete(id);
        done();
      });
  };
  const activateTab = (id: string) => {
    haptic("tick");
    const leaveSplit =
      !validSplit ||
      !paneIds(validSplit).includes(id) ||
      (!!fullscreen.tabId && fullscreen.tabId !== id);
    run(
      controller
        .activate(id, leaveSplit ? [id] : paneIds(validSplit))
        .then(() => {
          if (leaveSplit) setSplitLayout(null);
          setFocused(id);
          // Focusing another tab implicitly dismisses the overlay; clear the
          // crash marker with it or recovery would reopen a card whose tab
          // already lives in the sidebar.
          if (littleArcTabId && id !== littleArcTabId) {
            setLittleArcTabId(null);
            updateUi({ type: "setLittleArcActiveTab", id: null });
          }
        })
    );
  };
  const switchTab = (id: string) => {
    // Any activation path (quick-open, palette, rail, favorites, slots) must
    // bring a windowed tab home first, or the OS window would keep a dead
    // surface while the main browser steals the session. The ref, not the
    // render-captured state, decides — the event may land between renders.
    if (windowedTabsRef.current.includes(id)) {
      bringWindowTabHome(id, () => activateTab(id));
      return;
    }
    activateTab(id);
  };
  // A windowed tab returns home: close its OS window, then reveal it here.
  const revealTab = (id: string) => {
    if (!windowedTabsRef.current.includes(id)) {
      switchTab(id);
      return;
    }
    bringWindowTabHome(id, () => activateTab(id));
  };
  const createTabAndShow = (url?: string, workspaceId?: string) => {
    run(
      (url && workspaceId === undefined ? controller.openLink(url) : controller.createTab(url, workspaceId)).then((snapshot) => {
        setSplitLayout(null);
        setFocused(snapshot.activeTabId ?? null);
        // A new tab steals focus, which dismisses an open overlay without
        // its close path; drop the card state and marker here too.
        setLittleArcTabId(null);
        updateUi({ type: "setLittleArcActiveTab", id: null });
      })
    );
  };
  const createPrivateTabAndShow = (url?: string) => {
    run(
      controller
        .createTab(url, undefined, { private: true })
        .then((snapshot) => {
          setSplitLayout(null);
          setFocused(snapshot.activeTabId ?? null);
          setLittleArcTabId(null);
          updateUi({ type: "setLittleArcActiveTab", id: null });
        })
    );
  };
  const {
    syncState,
    syncPanelState,
    syncPlatformAvailable,
    startSyncConnect,
    cancelSyncConnect,
    handleSyncLoginCode,
    syncNow,
    disconnectSync,
  } = useFirefoxSync({
    controller,
    state,
    run,
    onLoginTabOpened: (tabId) => {
      setSettings(false);
      setSplitLayout(null);
      setFocused(tabId);
      setLittleArcTabId(null);
      updateUi({ type: "setLittleArcActiveTab", id: null });
    },
    onLoginError: (kind) => flashNotice(tr(`sync.error.${kind}`)),
  });
  const quickOpenSyncedDevices = useMemo(
    () => selectQuickOpenSyncedDevices(syncState.tabs),
    [syncState.tabs]
  );
  // New tabs stay in the browsing mode the user is in: submitting an address
  // while a private tab is focused opens a private tab, like other browsers.
  const createTabInActiveMode = (url?: string) => {
    if (activePrivate) createPrivateTabAndShow(url);
    else createTabAndShow(url);
  };
  const openSplitGroup = (group: SplitGroup) => {
    setSplitGroupDialog(null);
    run(restoreSavedSplit(group, (url, space) => controller.createTab(url, space), (id, ids) => controller.activate(id, ids)).then(layout => {
      setSplitLayout(layout);
      setFocused(layout.first);
    }));
  };
  // Rename reuses the save dialog: the upsert keeps the group's Space binding.
  const openSplitGroupRename = (group: SplitGroup) => {
    if (!state) return;
    pendingSplitSave.current = {
      splitGroupId: group.id,
      workspaceId: group.workspaceId ?? state.activeWorkspaceId,
      paneIds: [],
      orientation: group.orientation,
      ratioMilli: group.ratioMilli,
      crossRatioMilli: group.crossRatioMilli ?? 500,
    };
    setSplitGroupName(group.name);
    setSplitGroupDialog("save");
  };
  const confirmSplitGroupSave = () => {
    const pending = pendingSplitSave.current;
    const name = splitGroupName.trim();
    if (!pending || !name) return;
    setSplitGroupDialog(null);
    pendingSplitSave.current = null;
    run(controller.splitGroupSave({ ...pending, name }));
  };
  const confirmTabRename = () => {
    if (!renameTab) return;
    const { id, value } = renameTab;
    setRenameTab(null);
    run(controller.rename(id, value));
  };
  const exitSelectionMode = () => {
    setSelectionMode(false);
    setSelectedTabIds(new Set());
    setSelectionMoveMenu(false);
  };
  const toggleTabSelection = (tabId: string) => {
    setSelectedTabIds((current) => {
      const next = new Set(current);
      if (next.has(tabId)) next.delete(tabId);
      else next.add(tabId);
      return next;
    });
  };
  const closeSelectedTabs = () => {
    const targets = batchCloseTargets(
      [...selectedTabIds],
      state?.tabs ?? []
    );
    exitSelectionMode();
    targets.forEach((tabId) => closeTab(tabId));
  };
  const moveSelectedTabs = (workspaceId: string) => {
    const targets = batchMoveTargets(
      [...selectedTabIds],
      state?.tabs ?? [],
      workspaceId
    );
    exitSelectionMode();
    // The controller queue serializes the writes; the live split re-gates on
    // each commit, so no extra teardown is needed here. A failed move is
    // counted, not swallowed — the rest still proceed.
    let flow: Promise<unknown> = Promise.resolve();
    let failures = 0;
    targets.forEach((tabId) => {
      flow = flow
        .then(() => controller.setTabWorkspace(tabId, workspaceId))
        .catch(() => {
          failures += 1;
        });
    });
    void flow.then(() => {
      if (failures > 0) flashNotice(tr("chrome.selectionMoveFailed"));
    });
  };
  // Space icons switch directly; long-press opens the manager.
  const switchSpace = (id: string) => {
    if (!state || id === state.activeWorkspaceId) return;
    haptic("click");
    exitSelectionMode();
    run(
      controller.activateWorkspace(id).then((snapshot) => {
        setSplitLayout(null);
        setFocused(snapshot.activeTabId ?? null);
      })
    );
  };
  const stepSpace = (delta: number) => {
    if (!state?.workspaces.length) return;
    const index = state.workspaces.findIndex(
      (workspace) => workspace.id === state.activeWorkspaceId
    );
    if (index < 0) return;
    const next =
      state.workspaces[
        (index + delta + state.workspaces.length) % state.workspaces.length
      ];
    if (next) switchSpace(next.id);
  };
  // Shared Space-switcher payload (issue #19): one open state drives both
  // the centered dialog and the phone bottom sheet, so switching, creating,
  // and hardware-back dismissal behave identically in either presentation.
  const spaceSwitcherProps: SpaceSwitcherProps | null = state
    ? {
        workspaces: state.workspaces.map(w => ({ ...w, color: markerColor(w) })),
        onEditColor: uiHydrated && activeWorkspace ? () => {
          setSpaceEdit({ id: activeWorkspace.id, value: { ...initialSpacePalette(activeWorkspace.color), ...savedPalette } });
        } : undefined,
        activeWorkspaceId: state.activeWorkspaceId,
        counts: Object.fromEntries(
          state.workspaces.map((w) => [
            w.id,
            // Panels are background surfaces, not open pages: the badge
            // counts only what a Space switch would reveal.
            openTabs.filter((t) => t.workspaceId === w.id && !t.panel)
              .length,
          ])
        ),
        onSwitch: (id) => {
          setSpaceSwitcher(false);
          switchSpace(id);
        },
        onCreate: () => {
          run(
            controller
              .workspace(`Space ${(state.workspaces.length ?? 0) + 1}`)
              .then((snapshot) => {
                setSplitLayout(null);
                setFocused(snapshot.activeTabId ?? null);
                setSpaceSwitcher(false);
              })
          );
        },
        onRename: (id, name) => {
          run(
            controller.renameWorkspace(id, name).then(() => {
              flashNotice(tr("dialog.spaceRenamed"));
            })
          );
        },
        onDelete: (id) => {
          run(
            controller.removeWorkspace(id).then((snapshot) => {
              updateUi({ type: 'setSpacePalette', id, palette: null });
              setSplitLayout(null);
              setFocused(snapshot.activeTabId ?? null);
              flashNotice(tr("dialog.spaceDeleted"));
            })
          );
        },
        onReorder: (id, index) => {
          run(controller.moveWorkspace(id, index));
        },
        onClose: () => setSpaceSwitcher(false),
      }
    : null;
  const openBookmark = (bookmark: { id: string }) => {
    haptic("click");
    run(
      controller.openBookmark(bookmark.id).then((snapshot) => {
        setSplitLayout(null);
        setFocused(snapshot.activeTabId ?? null);
      })
    );
  };
  const editBookmark = (bookmark: {
    id: string;
    title: string;
    url: string;
    folderId?: string;
  }) => {
    setBookmarkEditing(bookmark.id);
    setBookmarkTitle(bookmark.title);
    setBookmarkUrl(bookmark.url);
    setBookmarkFolder(bookmark.folderId ?? "");
    setBookmarkManager(true);
  };
  const bookmarkTreeRow = (
    bookmark: { id: string; title: string; url: string; folderId?: string },
    indented: boolean
  ) => {
    const tab = bookmarkTabs.get(bookmark.id);
    // A promoted Favorite or deliberately unpinned page has its single row in
    // that region. The bookmark library still retains the saved link.
    if (tab && (tab.favorite || !tab.pinned)) return null;
    const isActive = !!tab && !tab.suspended && splitPaneIds.includes(tab.id);
    const title = bookmark.title || bookmark.url;
    const content = (
        <>
          <View className={c.tabFavicon}>
            {tab && playing.includes(tab.id) ? (
              <ChromeIcon className={cn("size-[13px]")} name="play" />
            ) : (
              <Favicon
                url={tab?.url || bookmark.url}
                fallback="globe"
                size={14}
                radius={4}
              />
            )}
          </View>
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.35}
            className={cn(
              c.tabTitle,
              isActive ? "text-ink font-medium" : "text-ink-muted font-normal"
            )}
          >
            {title}
          </Text>
          {!!validSplit && isActive && (
            <ChromeIcon
              className={cn("size-[13px]", "text-ink-muted")}
              name="split"
            />
          )}
          {windowedTabs.includes(tab?.id ?? bookmark.id) && (
            <ChromeIcon
              className={cn("size-[13px]", "text-ink-muted")}
              name="window"
            />
          )}
        </>
    );
    return (
      <View
        key={bookmark.id}
        className={cn(
          rowVariants({ density: "tab", selected: isActive }),
          c.tab,
          indented && c.bookmarkTreeIndent
        )}
      >
        {bookmarkButton(bookmark, isActive, c.tabDrag, content)}
        {tab && !tab.suspended && (
          <SidebarPressable
            accessibilityRole="button"
            accessibilityLabel={tr("chrome.closeNamedTab", { name: title })}
            hitSlop={hitSlopForTarget(26)}
            className={cn(c.tabClose, "active:bg-field-on-chrome")}
            onPress={() => closeTab(tab.id)}
          >
            <ChromeIcon
              className={cn(
                "size-[12px]",
                isActive ? "text-ink-muted" : "text-ink-faint opacity-55"
              )}
              name="close"
            />
          </SidebarPressable>
        )}
      </View>
    );
  };

  const bookmarkButton = (
    bookmark: { id: string; title: string; url: string },
    selected: boolean,
    className: string,
    children: React.ReactNode
  ) => {
    const tab = bookmarkTabs.get(bookmark.id);
    const title = bookmark.title || bookmark.url;
    const openMenu = (x: number, y: number) =>
      setSidebarMenu({ kind: "bookmark", id: bookmark.id, anchor: { x, y } });
    const row = {
      accessibilityLabel: tr("chrome.pinnedTabLabel", { name: title }),
      accessibilityState: { selected },
      onPress: () => (tab ? revealTab(tab.id) : openBookmark(bookmark)),
    };
    return tab && !tab.suspended ? (
      <DragSource
        {...row}
        className={className}
        reducedMotion={reducedMotion}
        onDragStart={(x, y) => beginDrag(tab.id, title, x, y)}
        onDragMove={moveDrag}
        onDragRelease={finishDrag}
        onDragCancel={cancelDrag}
        onLongPress={openMenu}
      >
        {children}
      </DragSource>
    ) : (
      <ContextPressable
        {...row}
        accessibilityRole="button"
        className={cn(className, "active:opacity-pressed")}
        contextOpen={sidebarMenu?.kind === "bookmark" && sidebarMenu.id === bookmark.id}
        onContextMenu={openMenu}
      >
        {children}
      </ContextPressable>
    );
  };

  const splitCandidate =
    active &&
    activatableTabs(openTabs, state?.activeWorkspaceId).some(
      (t) => t.id !== active.id && !!t.private === !!active.private
    );
  const toggleSplit = () => {
    if (validSplit) {
      const closing = validSplit;
      if (!target) return;
      setFocused(target);
      // Commit the survivor before retiring either surface, even when motion
      // is disabled or an earlier controller operation is still queued.
      run(
        controller.activate(target, [target]).then(() => {
          setSplitLayout((current) => (current === closing ? null : current));
        })
      );
    } else if (target) setSplitPickerTabId(target);
  };
  // Touch entry raises the soft keyboard (primary input on a keyboard-less
  // tablet); hardware shortcuts keep it suppressed to avoid the IME/⌘T
  // flicker under adjustNothing.
  const openQuickOpen = (mode: "touch" | "keyboard" = "keyboard") => {
    // Request a fallback snapshot for the focus transition. Capture completes
    // asynchronously; it cannot replace keeping the native page ancestors
    // mounted while the dialog changes pointerEvents.
    if (target && typeof platform.captureRendering === "function")
      platform.captureRendering(target);
    nextQuickOpenPresentation();
    setQuickOpenSoft(mode === "touch");
    setQuickOpenEdit(false);
    setQuickOpen(true);
  };
  // ⌘L and the address triggers share the centered dialog in edit mode:
  // submitting loads the URL in the same tab.
  const openLocationEditor = (mode: "touch" | "keyboard" = "keyboard") => {
    nextQuickOpenPresentation();
    setQuickOpenSoft(mode === "touch");
    setQuickOpenEdit(true);
    setQuickOpen(true);
  };
  const closeQuickOpen = () => {
    quickOpenInputRef.current?.blur();
    setQuickOpen(false);
    setQuickOpenEdit(false);
  };
  const favoriteCurrent = () => {
    const current = state?.tabs.find((t) => t.id === target);
    // A blank new tab has no saved destination, and private tabs are
    // forbidden saved roles by the domain.
    if (!current || current.url === NEW_TAB_URL || current.private) return;
    haptic("click");
    run(controller.setFavorite(current.id, !current.favorite));
  };
  const pinCurrent = () => {
    const current = state?.tabs.find((t) => t.id === target);
    if (!current || current.url === NEW_TAB_URL || current.private) return;
    haptic("click");
    run(controller.setPinned(current.id, !current.pinned));
  };
  const canGoBack = !!target && !!navigation[target]?.canGoBack;
  const canGoForward = !!target && !!navigation[target]?.canGoForward;
  // The reload affordance doubles as stop while the page is still loading,
  // the convention every mainstream browser address row follows.
  const targetLoading = !!target && !!navigation[target]?.loading;
  // Site-scoped page actions (desktop-site toggle) key off the page origin.
  const pageOrigin = (() => {
    try {
      const parsed = new URL(targetUrl);
      return ["http:", "https:"].includes(parsed.protocol) ? parsed.origin : null;
    } catch { return null; }
  })();
  const targetTab = target
    ? state?.tabs.find((tab) => tab.id === target) ?? null
    : null;
  const targetReaderState = target ? browser.readerStates[target] : undefined;
  const canToggleReader = canToggleReaderMode(targetTab, targetReaderState);
  const readerActive = Boolean(targetReaderState?.active);
  const toggleReaderMode = useCallback(() => {
    if (!target || !canToggleReaderMode(targetTab, browser.readerStates[target])) return;
    void browser.setReaderMode(target, !browser.readerStates[target]?.active);
  }, [target, targetTab, browser]);
  const menuTab = ctxMenuTabId
    ? state?.tabs.find((t) => t.id === ctxMenuTabId) ?? null
    : null;
  const closeTab = (tabId: string, returnToTabId?: string) => {
    closedTabs.remember(state?.tabs.find((tab) => tab.id === tabId));
    // The domain seeds the active space's replacement atomically when the
    // space empties; panes follow the published activeTabId.
    run(
      controller.close(tabId, returnToTabId).then(() => {
        if (validSplit && paneIds(validSplit).includes(tabId))
          setSplitLayout(null);
      })
    );
  };
  // Sidebar web panels: a panel is a background tab rendered in the sidebar
  // instead of the content canvas, so opening one never disturbs the active
  // tab, the split, or the Space — like adding a bookmark row.
  const openPanel = ui.sidebarPanelId
    ? (state?.tabs.find(
        (tab) => tab.id === ui.sidebarPanelId && tab.panel
      ) ?? null)
    : null;
  const panelNav = openPanel ? navigation[openPanel.id] : undefined;
  const openPanelView = (id: string) => {
    haptic("tick");
    updateUi({ type: "setSidebarPanel", id });
  };
  const closePanelView = () => {
    haptic("tick");
    updateUi({ type: "setSidebarPanel", id: null });
  };
  const createPanelFromCurrent = () => {
    if (!targetTab || targetTab.url === NEW_TAB_URL) return;
    haptic("click");
    // The panel inherits the current tab's privacy: a panel added from a
    // private tab lives and dies with that private session.
    run(
      controller
        .createPanelTab(targetTab.url, { private: targetTab.private })
        .then((id) => updateUi({ type: "setSidebarPanel", id }))
    );
  };
  const removePanel = (tabId: string) => {
    haptic("tick");
    if (ui.sidebarPanelId === tabId)
      updateUi({ type: "setSidebarPanel", id: null });
    run(controller.close(tabId));
  };
  // A restored pointer can outlive its panel (removed, or a private panel
  // after a restart); fall back to the library instead of a dead view. The
  // gate mirrors the Little Arc one-shot above: until the preferences read
  // and the session snapshot both land, a missing panel means "not loaded
  // yet", not gone — sweeping early would erase the restored view and
  // persist the erasure.
  useEffect(() => {
    if (isStalePanelPointer(uiHydrated, state?.tabs, ui.sidebarPanelId))
      updateUi({ type: "setSidebarPanel", id: null });
  }, [uiHydrated, state, ui.sidebarPanelId, updateUi]);

  const promoteLittleArc = useCallback(() => {
    const spaceName = activeWorkspace?.name || tr("chrome.thisSpace");
    externalLaunchRef.current = null;
    littleArcTranslateY.setValue(0);
    littleArcOpacity.setValue(1);
    littleArcHeaderCollapsed.setValue(0);
    littleArcHeaderHiddenRef.current = false;
    setLittleArcHeaderHidden(false);
    setLittleArcTabId(null);
    // The promoted tab becomes a permanent resident; no overlay marker remains.
    updateUi({ type: "setLittleArcActiveTab", id: null });
    flashNotice(tr("littleArc.openInSpace", { space: spaceName }));
  }, [
    activeWorkspace?.name,
    flashNotice,
    littleArcHeaderCollapsed,
    littleArcOpacity,
    littleArcTranslateY,
    tr,
  ]);
  const closeLittleArc = useCallback(() => {
    const id = littleArcTabId;
    const launch = externalLaunchRef.current?.tabId === id ? externalLaunchRef.current : null;
    externalLaunchRef.current = null;
    if (id && linkPreview?.preview === id) {
      run(controller.close(id, linkPreview.source).then(snapshot => {
        setLinkPreview(null);
        setLittleArcTabId(null);
        updateUi({ type: "setLittleArcActiveTab", id: null });
        setFocused(snapshot.activeTabId ?? null);
      }));
      return;
    }
    Animated.parallel([
      Animated.timing(littleArcTranslateY, {
        toValue: 800,
        duration: 180,
        useNativeDriver: true,
      }),
      Animated.timing(littleArcOpacity, {
        toValue: 0,
        duration: 160,
        useNativeDriver: true,
      }),
    ]).start(() => {
      littleArcTranslateY.setValue(0);
      littleArcOpacity.setValue(1);
      littleArcHeaderCollapsed.setValue(0);
      littleArcHeaderHiddenRef.current = false;
      setLittleArcHeaderHidden(false);
      setLittleArcTabId(null);
      updateUi({ type: "setLittleArcActiveTab", id: null });
      if (id) closeTab(id, launch?.returnToTabId);
      if (launch) {
        platform.minimizeToCaller?.().then((handled) => {
          if (!handled && Platform.OS === "android") {
            BackHandler.exitApp();
          }
        });
      }
    });
  }, [
    closeTab,
    linkPreview,
    run,
    littleArcHeaderCollapsed,
    littleArcOpacity,
    littleArcTabId,
    littleArcTranslateY,
  ]);
  const littleArcPanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, gesture) =>
          Math.abs(gesture.dy) > 6 && Math.abs(gesture.dy) > Math.abs(gesture.dx) * 1.5,
        onPanResponderMove: (_, gesture) => {
          if (gesture.dy > 0) {
            littleArcTranslateY.setValue(gesture.dy);
          } else if (gesture.dy < -10 && !littleArcHeaderHiddenRef.current) {
            littleArcHeaderHiddenRef.current = true;
            setLittleArcHeaderHidden(true);
            Animated.timing(littleArcHeaderCollapsed, {
              toValue: 1,
              duration: 200,
              useNativeDriver: false,
            }).start();
          }
        },
        onPanResponderRelease: (_, gesture) => {
          if (gesture.dy < -20 && !littleArcHeaderHiddenRef.current) {
            littleArcHeaderHiddenRef.current = true;
            setLittleArcHeaderHidden(true);
            Animated.timing(littleArcHeaderCollapsed, {
              toValue: 1,
              duration: 200,
              useNativeDriver: false,
            }).start();
          } else if (gesture.dy > 0 && (gesture.dy > 120 || gesture.vy > 0.6)) {
            Animated.parallel([
              Animated.timing(littleArcTranslateY, {
                toValue: 800,
                duration: 180,
                useNativeDriver: true,
              }),
              Animated.timing(littleArcOpacity, {
                toValue: 0,
                duration: 160,
                useNativeDriver: true,
              }),
            ]).start(() => {
              littleArcTranslateY.setValue(0);
              littleArcOpacity.setValue(1);
              littleArcHeaderCollapsed.setValue(0);
              littleArcHeaderHiddenRef.current = false;
              setLittleArcHeaderHidden(false);
              closeLittleArc();
            });
          } else {
            Animated.spring(littleArcTranslateY, {
              toValue: 0,
              bounciness: 4,
              useNativeDriver: true,
            }).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(littleArcTranslateY, {
            toValue: 0,
            bounciness: 4,
            useNativeDriver: true,
          }).start();
        },
      }),
    [
      closeLittleArc,
      littleArcHeaderCollapsed,
      littleArcOpacity,
      littleArcTranslateY,
    ]
  );
  const stepTab = (delta: number) => {
    const tabs = activatableTabs(openTabs, state?.activeWorkspaceId);
    if (!tabs.length) return;
    const index = tabs.findIndex((t) => t.id === target);
    const next = tabs[(Math.max(index, 0) + delta + tabs.length) % tabs.length];
    switchTab(next.id);
  };
  registry.register("tab.new", openQuickOpen);
  registry.register("private.newTab", () => createPrivateTabAndShow());
  registry.register("window.new", () => {
    void platform.openInNewWindow?.(null).catch(() => {});
  });
  registry.register("tab.close", () => {
    if (target) closeTab(target);
  });
  registry.register("tab.reopen", () => {
    const last = closedTabs.take();
    if (last) createTabAndShow(last.url, last.workspaceId);
  });
  registry.register("tab.next", () => stepTab(1));
  registry.register("tab.prev", () => stepTab(-1));
  registry.register("location.focus", openLocationEditor);
  registry.register("commandPalette.open", () => setPalette((p) => !p));
  registry.register("history.open", () => setHistoryOpen(true));
  registry.register("find.open", () => {
    if (target) {
      setFindResult(null);
      lastFindQuery.current = "";
      setFindTab(target);
    }
  });
  registry.register("browser.copyUrl", () => {
    const current = state?.tabs.find((t) => t.id === target);
    if (!current) return;
    if (typeof platform.copyToClipboard === "function") {
      platform.copyToClipboard(current.url);
      flashNotice(tr("chrome.urlCopied"));
    }
  });
  registry.register("browser.copyUrlMarkdown", () => {
    const current = state?.tabs.find((t) => t.id === target);
    if (!current) return;
    if (typeof platform.copyToClipboard !== "function") return;
    const title = (current.customTitle || current.title || current.url).replace(
      /[\[\]]/g,
      ""
    );
    platform.copyToClipboard(`[${title}](${current.url})`);
    flashNotice(tr("chrome.urlMarkdownCopied"));
  });
  registry.register("browser.zoomIn", () => {
    if (target) platform.zoom?.(target, "in");
  });
  registry.register("browser.zoomOut", () => {
    if (target) platform.zoom?.(target, "out");
  });
  registry.register("browser.zoomReset", () => {
    if (target) platform.zoom?.(target, "reset");
  });
  registry.register("browser.readerMode", toggleReaderMode);
  registry.register("tabs.clearUnpinned", () => {
    if (!state) return;
    const targets = clearUnpinnedTargets(openTabs, state.activeWorkspaceId);
    targets.forEach((tabId) => closeTab(tabId));
    if (targets.length)
      flashNotice(tr("chrome.clearedUnpinned", { count: targets.length }));
  });
  registry.register("space.next", () => stepSpace(1));
  registry.register("space.prev", () => stepSpace(-1));
  registry.register("browser.captureShare", () => {
    const current = state?.tabs.find((t) => t.id === target);
    if (!current || current.private || current.suspended || current.url === NEW_TAB_URL) {
      flashNotice(tr("chrome.captureUnavailable"));
      return;
    }
    if (
      typeof platform.capturePagePdf !== "function" ||
      typeof platform.sharePagePdf !== "function"
    )
      return;
    flashNotice(tr("chrome.captureStarted"));
    void platform
      .capturePagePdf(current.id)
      .then((path) => platform.sharePagePdf?.(path))
      .catch(() => setError(tr("chrome.captureFailed")));
  });
  registry.register("browser.back", goBack);
  registry.register("browser.forward", () => invoke(Commands.goForward));
  registry.register("browser.reload", () => invoke(Commands.reload));
  const toggleToolbar = () => {
    if (!uiHydrated || contentFullscreen || isLittleArc) return;
    setToolbarPeek(false);
    updateUi({ type: "toggleToolbar" });
  };
  registry.register("toolbar.toggle", toggleToolbar);
  registry.register("sidebar.toggle", toggleSidebar);
  registry.register("favorites.toggle", favoriteCurrent);
  registry.register("favorites.addCurrent", () => {
    if (target && targetUrl !== NEW_TAB_URL)
      run(controller.setFavorite(target, true));
  });
  registry.register("pins.toggle", pinCurrent);
  registry.register("settings.open", () => setSettings(true));
  registry.register("space.manage", () => setSpaceSwitcher(true));
  registry.register("tab.reset", () => {
    if (target) run(controller.reset(target));
  });
  registry.register("browser.split", () => {
    if (!validSplit) toggleSplit();
  });
  const openGrid = () => {
    if (!state || !targetTab || isLittleArc || contentFullscreen) return;
    const layout = gridLayoutFor(openTabs, state.activeWorkspaceId, targetTab.id, windowedTabs);
    if (!layout) return;
    run(controller.activate(layout.first, paneIds(layout)).then(() => {
      setSplitLayout(layout);
      setFocused(layout.first);
    }));
  };
  registry.register("browser.split.grid", openGrid);
  for (const orientation of ["horizontal", "vertical"] as const) {
    registry.register(`browser.split.${orientation}`, () => {
      if (isLittleArc || !targetTab) return;
      if (validSplit) {
        run(controller.activate(targetTab.id, paneIds(validSplit)).then(() => {
          setSplitLayout({ ...validSplit, orientation });
          setFocused(targetTab.id);
        }));
        return;
      }
      const tabs = activatableTabs(openTabs, state?.activeWorkspaceId).filter(tab =>
        !!tab.private === !!targetTab.private && !windowedTabsRef.current.includes(tab.id));
      const index = tabs.findIndex(tab => tab.id === targetTab.id);
      const partner = tabs[index + 1] ?? tabs[index - 1];
      if (index < 0 || !partner) return;
      const first = targetTab.id, second = partner.id;
      run(controller.activate(first, [first, second]).then(() => {
        setSplitLayout({ first, second, orientation, ratio: 0.5 });
        setFocused(first);
      }));
    });
  }
  registry.register("browser.split.close", () => {
    if (validSplit) toggleSplit();
  });
  registry.register("browser.splitGroup.save", () => {
    const split = validSplit;
    const first = state?.tabs.find(tab => tab.id === split?.first);
    if (!state || !split || !first) {
      flashNotice(tr("splitGroup.none"));
      return;
    }
    if (first.private) { flashNotice(tr("splitGroup.private")); return; }
    pendingSplitSave.current = {
      splitGroupId: null,
      workspaceId: state.activeWorkspaceId,
      paneIds: paneIds(split),
      orientation: split.orientation,
      ratioMilli: Math.round(split.ratio * 1000),
      crossRatioMilli: Math.round((split.crossRatio ?? 0.5) * 1000),
    };
    setSplitGroupName(tabLabel(first) || first.url);
    setSplitGroupDialog("save");
  });
  registry.register("browser.splitGroup.manage", () =>
    setSplitGroupDialog("manage")
  );
  registry.register("browser.focusPane.1", () => {
    if (first) setFocused(first.id);
  });
  registry.register("browser.focusPane.2", () => {
    if (second) setFocused(second.id);
  });
  for (let i = 1; i <= 9; i++)
    registry.register(`tab.activate.${i}`, () => {
      const tab = activatableTabs(openTabs, state?.activeWorkspaceId)[
        i - 1
      ];
      if (tab) switchTab(tab.id);
    });
  useEffect(() => {
    run(initializeBrowserPermissions().then(() => controller.initialize()));
    return controller.subscribePersistenceError((failure) => {
      if (failure) setError(failure.message);
    });
  }, []);
  // Existing installs carry a pre-Tab-cycling keymap inside their snapshot,
  // so Rust's new defaults never load for them; append the TAB bindings
  // once if they are missing (controller.keymap persists the merged set).
  const keymapMigrated = useRef(false);
  const tabCycleBindings: KeyBinding[] = [
    {
      key: "TAB",
      meta: true,
      ctrl: false,
      alt: false,
      shift: false,
      command: "tab.next",
    },
    {
      key: "TAB",
      meta: true,
      ctrl: false,
      alt: false,
      shift: true,
      command: "tab.prev",
    },
    {
      key: "TAB",
      meta: false,
      ctrl: true,
      alt: false,
      shift: false,
      command: "tab.next",
    },
    {
      key: "TAB",
      meta: false,
      ctrl: true,
      alt: false,
      shift: true,
      command: "tab.prev",
    },
  ];
  // Arc N-family fill-ins for snapshots that predate Rust keymap v2.
  // Rust restore already remaps when keymapVersion < 2; this covers live
  // sessions whose snapshot arrived before that migration ran.
  const arcHostNBindings: KeyBinding[] = [
    {
      key: "n",
      meta: true,
      ctrl: false,
      alt: false,
      shift: false,
      command: "window.new",
    },
    {
      key: "n",
      meta: false,
      ctrl: true,
      alt: false,
      shift: false,
      command: "window.new",
    },
    {
      key: "n",
      meta: true,
      ctrl: false,
      alt: false,
      shift: true,
      command: "private.newTab",
    },
    {
      key: "n",
      meta: false,
      ctrl: true,
      alt: false,
      shift: true,
      command: "private.newTab",
    },
    // Little Arc stand-in (⌥⌘N / ⌥⌃N).
    {
      key: "n",
      meta: true,
      ctrl: false,
      alt: true,
      shift: false,
      command: "window.new",
    },
    {
      key: "n",
      meta: false,
      ctrl: true,
      alt: true,
      shift: false,
      command: "window.new",
    },
    // Devices that swallow Ctrl/Cmd+Shift+N still get a private chord.
    {
      key: "n",
      meta: false,
      ctrl: false,
      alt: true,
      shift: true,
      command: "private.newTab",
    },
    // keymap v3 Arc extras (clear / zoom / space / markdown).
    {
      key: "k",
      meta: true,
      ctrl: false,
      alt: false,
      shift: true,
      command: "tabs.clearUnpinned",
    },
    {
      key: "k",
      meta: false,
      ctrl: true,
      alt: false,
      shift: true,
      command: "tabs.clearUnpinned",
    },
    {
      key: "PLUS",
      meta: true,
      ctrl: false,
      alt: false,
      shift: false,
      command: "browser.zoomIn",
    },
    {
      key: "PLUS",
      meta: false,
      ctrl: true,
      alt: false,
      shift: false,
      command: "browser.zoomIn",
    },
    {
      key: "EQUALS",
      meta: true,
      ctrl: false,
      alt: false,
      shift: false,
      command: "browser.zoomIn",
    },
    {
      key: "EQUALS",
      meta: false,
      ctrl: true,
      alt: false,
      shift: false,
      command: "browser.zoomIn",
    },
    {
      key: "MINUS",
      meta: true,
      ctrl: false,
      alt: false,
      shift: false,
      command: "browser.zoomOut",
    },
    {
      key: "MINUS",
      meta: false,
      ctrl: true,
      alt: false,
      shift: false,
      command: "browser.zoomOut",
    },
    {
      key: "0",
      meta: true,
      ctrl: false,
      alt: false,
      shift: false,
      command: "browser.zoomReset",
    },
    {
      key: "0",
      meta: false,
      ctrl: true,
      alt: false,
      shift: false,
      command: "browser.zoomReset",
    },
    {
      key: "c",
      meta: true,
      ctrl: false,
      alt: true,
      shift: true,
      command: "browser.copyUrlMarkdown",
    },
    {
      key: "c",
      meta: false,
      ctrl: true,
      alt: true,
      shift: true,
      command: "browser.copyUrlMarkdown",
    },
    {
      key: "DPAD_LEFT",
      meta: true,
      ctrl: false,
      alt: true,
      shift: false,
      command: "space.prev",
    },
    {
      key: "DPAD_LEFT",
      meta: false,
      ctrl: true,
      alt: true,
      shift: false,
      command: "space.prev",
    },
    {
      key: "DPAD_RIGHT",
      meta: true,
      ctrl: false,
      alt: true,
      shift: false,
      command: "space.next",
    },
    {
      key: "DPAD_RIGHT",
      meta: false,
      ctrl: true,
      alt: true,
      shift: false,
      command: "space.next",
    },
    {
      key: "DPAD_UP",
      meta: true,
      ctrl: false,
      alt: true,
      shift: false,
      command: "tab.prev",
    },
    {
      key: "DPAD_DOWN",
      meta: true,
      ctrl: false,
      alt: true,
      shift: false,
      command: "tab.next",
    },
  ];
  useEffect(() => {
    if (!state || keymapMigrated.current) return;
    keymapMigrated.current = true;
    // Rust restore owns remaps + keymapVersion bumps. Once at v3, do not
    // rewrite Shift+N or re-append Arc chords (preserves user removals).
    if ((state.keymapVersion ?? 0) >= 3) return;
    const bindings = [...(state.keyBindings ?? [])];
    const additions: KeyBinding[] = [];
    if (!bindings.some((binding) => binding.key === "TAB"))
      additions.push(...tabCycleBindings);
    // Append only free chords. Shift+N window→private stays in Rust migration.
    const occupied = (binding: KeyBinding) =>
      bindings.some(
        (existing) =>
          existing.key === binding.key &&
          existing.meta === binding.meta &&
          existing.ctrl === binding.ctrl &&
          existing.alt === binding.alt &&
          existing.shift === binding.shift
      );
    additions.push(
      ...arcHostNBindings.filter((binding) => !occupied(binding))
    );
    if (additions.length) run(controller.keymap([...bindings, ...additions]));
  }, [state]);

  // The trailing snapshot save is forced to disk when the app backgrounds
  // so process death cannot lose the last mutation.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") run(controller.flush());
    });
    return () => subscription.remove();
  }, []);
  // Site boosts stream to the native side as a flat host→css list; GeckoView
  // injects the matching css each time a page finishes loading.
  useEffect(() => {
    if (!uiHydrated) return;
    if (typeof platform.setBoosts !== "function") return;
    const map = ui.boosts
      .filter((boost) => boost.enabled && boost.css)
      .map((boost) => ({
        host: normalizeBoostHost(boost.host),
        css: boost.css,
      }))
      .filter((boost) => !!boost.host);
    platform.setBoosts(JSON.stringify(map));
  }, [ui.boosts, uiHydrated]);
  useEffect(() => {
    browserExtensions?.setActiveTab(target ?? null);
  }, [target, browser.ready]);
  // Per-site permission decisions live outside the Rust snapshot: load once
  // at startup, then stream the rule list to the native delegates whenever
  // it changes. No rule means the site's next request asks the user.
  useEffect(() => {
    if (typeof platform.setSitePermissionRules !== "function") return;
    // Native expects {origin, kind, allow}; the store keeps decision strings.
    platform.setSitePermissionRules(
      JSON.stringify(
        sitePermissions.all().map((rule) => ({
          origin: rule.origin,
          kind: rule.kind,
          allow: rule.decision === "allow",
        }))
      )
    );
  }, [permissionRulesVersion]);
  const decidePermission = (choice: PermissionChoice) => {
    if (!permissionRequest) return;
    run(answerBrowserPermission(permissionRequest.requestId, choice));
  };
  useEffect(() => {
    if (!uiHydrated || Platform.OS !== "android") return;
    if (typeof platform.setFullscreen === "function")
      platform.setFullscreen(ui.fullscreen);
  }, [ui.fullscreen, uiHydrated]);
  // Narrow windows (portrait, split screen) collapse the sidebar to the rail;
  // crossing back expands it. Manual toggles still apply between crossings.
  const {
    width: windowWidth,
    height: windowHeight,
    fontScale: windowFontScale,
  } = useWindowDimensions();
  const safeInsets = useSafeAreaInsets();
  const sidebarLimits = sidebarSizing(
    ui.sidebarWidth,
    windowWidth -
      safeInsets.left -
      safeInsets.right -
      (ui.framePx.left + ui.framePx.right) / PixelRatio.get() -
      space.sm,
    gridActive || renderSplit?.orientation === "horizontal"
  );
  const favoriteColumns = Math.min(
    3,
    Math.max(
      1,
      Math.floor((sidebarLimits.width - space.lg * 2) / 48)
    )
  );
  // Render one screen first so a large Space cannot delay the incoming page.
  const initialSidebarRows = Math.max(1, Math.ceil(windowHeight / size.tabRow));
  useLayoutEffect(() => {
    sidebarDropActive.current = !ui.sidebarCollapsed && !contentFullscreen;
    ++sidebarDropEpoch.current;
    clearSidebarDropBounds();
  }, [
    ui.sidebarCollapsed,
    contentFullscreen,
    state?.activeWorkspaceId,
    sidebarLimits.width,
    windowWidth,
  ]);
  const compactWindow = windowWidth < 840;
  useEffect(() => {
    if (isLittleArc || contentFullscreen) setTabSwitcher(false);
  }, [isLittleArc, contentFullscreen]);
  // Issue #19: only the compact tier re-layouts — wider windows resolve to
  // "top" no matter what the stored phone preference says, so the tablet
  // path keeps today's structure.
  const phoneChromeLayout = resolvePhoneChromeLayout(
    ui.phoneChromeLayout,
    compactWindow
  );
  const bottomChrome = phoneChromeLayout === "bottom";
  const hybridChrome = phoneChromeLayout === "hybrid";
  const dockedBarVisible =
    (bottomChrome || hybridChrome) && !ui.toolbarHidden && !contentFullscreen && !isLittleArc;
  const spaceBottomSheet = phoneChromeLayout !== "top";
  const hybridBarTabs: HybridBarTab[] = hybridChrome
    ? Array.from(
        new Map(
          [
            ...(sidebar.split?.pages ?? []),
            ...sidebar.favorites,
            ...sidebar.railTabs,
            ...(activePrivate ? sidebar.privateTabs : []),
          ].map((tab) => [
            tab.id,
            {
              id: tab.id,
              title: tabLabel(tab),
              url: tab.url,
              active: splitPaneIds.includes(tab.id) && !tab.suspended,
              playing: playing.includes(tab.id),
            },
          ])
        ).values()
      )
    : [];
  const swipeableTabs = collectSwipeableTabs(
    openTabs,
    state?.activeWorkspaceId
  );
  const toolbarTabSwipe = useToolbarTabSwipe({
    enabled:
      swipeableTabs.length > 1 &&
      !overlayOpen &&
      !selectionMode &&
      !isLittleArc &&
      !contentFullscreen &&
      !permissionRequest &&
      !findTab,
    tabs: swipeableTabs,
    currentTabId: target,
    reducedMotion,
    labelOf: tabLabel,
    onSwitchTab: switchTab,
  });
  const littleArcCardStyle = useMemo(() => {
    if (!isLittleArc) return undefined;
    const bodyWidth = windowWidth - safeInsets.left - safeInsets.right;
    const bodyHeight = windowHeight - safeInsets.top - safeInsets.bottom;
    const isLandscape = windowWidth >= windowHeight;

    if (!isLandscape) {
      // Portrait (e.g. mobile phone):
      // Clean sheet appearance: close to top status bar, generous width, balanced margins.
      const horizontalGutter = LITTLE_ARC_PORTRAIT_GUTTER;
      const cardWidth = Math.max(bodyWidth - horizontalGutter * 2, 280);
      const topGutter = 6;
      const bottomGutter = 10;
      const cardHeight = Math.max(bodyHeight - topGutter - bottomGutter, 360);
      return {
        width: cardWidth,
        height: cardHeight,
        left: horizontalGutter,
        top: topGutter,
      };
    }

    // Landscape (e.g. tablet / wide desktop):
    // Elegant floating modal centered horizontally & vertically with balanced margins.
    const cardWidth = Math.min(bodyWidth * 0.84, 1120);
    const maxCardHeight = bodyHeight - 48;
    const cardHeight = Math.min(maxCardHeight, 820);
    const cardLeft = Math.round((bodyWidth - cardWidth) / 2);
    const cardTop = Math.round((bodyHeight - cardHeight) / 2);
    return {
      width: cardWidth,
      height: cardHeight,
      left: cardLeft,
      top: cardTop,
    };
  }, [
    isLittleArc,
    windowWidth,
    windowHeight,
    safeInsets.left,
    safeInsets.right,
    safeInsets.top,
    safeInsets.bottom,
  ]);
  const [appLifecycleState, setAppLifecycleState] = useState(
    AppState.currentState
  );
  useEffect(() => {
    const subscription = AppState.addEventListener(
      "change",
      setAppLifecycleState
    );
    setAppLifecycleState(AppState.currentState);
    return () => subscription.remove();
  }, []);
  const remoteScope = suggestionScope(
    uiHydrated && ui.remoteSuggestions && appLifecycleState === "active" && !activePrivate && !isLittleArc,
    targetTab
  );
  const sidebarWindow = useRef({
    acceptedCompact: compactWindow,
    recovering: false,
  });
  useEffect(() => {
    if (!uiHydrated) return;
    const next = advanceSidebarWindow(sidebarWindow.current, {
      width: windowWidth,
      appState: appLifecycleState ?? null,
      pipVisible,
      restoredWindowWidth: pip.state.restoredWindowWidth,
    });
    sidebarWindow.current = next.state;
    if (next.collapsed !== undefined)
      updateUi({ type: "setSidebarCollapsed", collapsed: next.collapsed });
  }, [
    windowWidth,
    uiHydrated,
    pipVisible,
    pip.state.restoredWindowWidth,
    appLifecycleState,
  ]);
  useEffect(() => {
    const subscriptions = [
      DeviceEventEmitter.addListener(
        "BrowserCommand",
        (event: { command: string }) => registry.execute(event.command)
      ),
      DeviceEventEmitter.addListener(
        "BrowserNavigation",
        // Detached/retired sessions report here, including fullscreen=false.
        // Keep the same UI state path as the mounted Surface callback.
        (event: Navigation) => onNavigation(event)
      ),
      DeviceEventEmitter.addListener(
        "BrowserFindResult",
        (event: { tabId: string; current: number; total: number }) => {
          if (findTab === event.tabId)
            setFindResult({ current: event.current, total: event.total });
        }
      ),
      DeviceEventEmitter.addListener(
        "BrowserScroll",
        (event: { tabId: string; scrollY: number; deltaY: number }) => {
          if (event.tabId === littleArcTabId) {
            if (event.deltaY > 15 && !littleArcHeaderHiddenRef.current) {
              littleArcHeaderHiddenRef.current = true;
              setLittleArcHeaderHidden(true);
              Animated.timing(littleArcHeaderCollapsed, {
                toValue: 1,
                duration: 200,
                useNativeDriver: false,
              }).start();
            } else if (
              (event.deltaY < -15 || event.scrollY <= 10) &&
              littleArcHeaderHiddenRef.current
            ) {
              littleArcHeaderHiddenRef.current = false;
              setLittleArcHeaderHidden(false);
              Animated.spring(littleArcHeaderCollapsed, {
                toValue: 0,
                bounciness: 4,
                useNativeDriver: false,
              }).start();
            }
          }
        }
      ),
      DeviceEventEmitter.addListener(
        "BrowserDownload",
        (event: { filename: string; location?: string }) => {
          flashNotice(
            `Saved ${event.filename || "download"}${
              event.location ? ` to ${event.location}` : ""
            }`
          );
        }
      ),
      DeviceEventEmitter.addListener(
        "BrowserDownloadFailed",
        (event: { id?: string; error?: string }) => {
          flashNotice(event.error || tr("chrome.downloadFailed"));
        }
      ),
      DeviceEventEmitter.addListener(
        "BrowserFileSelectionFailed",
        (event: { error: string }) => {
          flashNotice(event.error || tr("chrome.fileFailed"));
        }
      ),
      DeviceEventEmitter.addListener(
        "BrowserLoadError",
        (event: { tabId: string; code: number; security: boolean }) => {
          if (
            !controller
              .getSnapshot()
              ?.tabs.some((tab) => tab.id === event.tabId && !tab.suspended)
          )
            return;
          setTabErrors((old) => ({
            ...old,
            [event.tabId]: event.security
              ? `Connection not secure (code ${event.code})`
              : `Page failed to load (code ${event.code})`,
          }));
        }
      ),
      DeviceEventEmitter.addListener(
        "BrowserNewWindow",
        (event: {
          requestId: number;
          openerTabId: string;
          uri: string;
          extension?: boolean;
        }) => {
          run(
            controller.openWindow(event).then((snapshot) => {
              if (event.extension) setSettings(false);
              setSplitLayout(null);
              setFocused(snapshot.activeTabId ?? null);
            })
          );
        }
      ),
      DeviceEventEmitter.addListener("BrowserSyncLoginCode", handleSyncLoginCode),
      DeviceEventEmitter.addListener(
        "BrowserNewWindowFailed",
        (event: { error: string }) => {
          flashNotice(event.error || tr("chrome.popupFailed"));
        }
      ),
      DeviceEventEmitter.addListener(
        "BrowserExtensionError",
        (event: { error: string }) =>
          flashNotice(localizeExtensionError(event.error, language))
      ),
      DeviceEventEmitter.addListener(
        "BrowserFocusWindow",
        (event: { tabId: string }) => {
          run(
            focusBrowserWindow(controller, event.tabId, () => {
              setSplitLayout(null);
              setFocused(event.tabId);
            })
          );
        }
      ),
      DeviceEventEmitter.addListener(
        "BrowserExtensionTabRequest",
        (event: { requestId: number; tabId: string; action: string }) => {
          const apply = async () => {
            try {
              const tab = controller
                .getSnapshot()
                ?.tabs.find(
                  (item) => item.id === event.tabId && !item.suspended
                );
              if (!tab)
                throw new Error("Extension target tab is no longer available");
              if (event.action !== "close" && event.action !== "activate")
                throw new Error("Unsupported extension tab action");
              await controller.applyExtensionTabRequest(
                event.tabId,
                event.action,
                async () =>
                  (await browserExtensions?.claimTabRequest(event.requestId)) ??
                  false
              );
              if (event.action === "activate") {
                setSplitLayout(null);
                setFocused(event.tabId);
                browserExtensions?.setActiveTab(event.tabId);
              }
              browserExtensions?.resolveTabRequest(event.requestId, true);
            } catch (error) {
              browserExtensions?.resolveTabRequest(event.requestId, false);
              flashNotice(String(error));
            }
          };
          void apply();
        }
      ),
      DeviceEventEmitter.addListener(
        "BrowserCloseWindow",
        (event: { tabId: string }) => {
          // Script closure addresses its own session, never the currently focused pane.
          run(controller.close(event.tabId));
        }
      ),
      DeviceEventEmitter.addListener(
        "BrowserMedia",
        (event: { tabId: string; playing: boolean }) => {
          if (
            !controller
              .getSnapshot()
              ?.tabs.some((tab) => tab.id === event.tabId && !tab.suspended)
          )
            return;
          setPlaying((old) =>
            event.playing
              ? [...new Set([...old, event.tabId])]
              : old.filter((id) => id !== event.tabId)
          );
        }
      ),
    ];
    platform.refreshMedia();
    return () => subscriptions.forEach((sub) => sub.remove());
    // littleArcTabId gates BrowserScroll-driven header collapse; without it
    // the listener closes over a stale null and never matches the tab.
  }, [findTab, reducedMotion, language, littleArcTabId]);
  useEffect(() => {
    // Hardware back closes the topmost surface in this priority order and
    // only falls through to web-content goBack when nothing is open.
    const modals: [boolean, () => void][] = [
      [!!permissionRequest, () => decidePermission("dismiss")],
      [quickOpen, closeQuickOpen],
      [tabSwitcher, () => setTabSwitcher(false)],
      [!!findTab, closeFind],
      [!!ctxMenuTabId, () => setCtxMenuTabId(null)],
      [!!sidebarMenu, () => setSidebarMenu(null)],
      [!!splitPickerTabId, () => setSplitPickerTabId(null)],
      [newFolderOpen, closeNewFolder],
      [spaceSwitcher, closeSpaces],
      [
        historyOpen,
        () => closeSettingsChild("history", () => setHistoryOpen(false)),
      ],
      [palette, () => setPalette(false)],
      [keys, () => closeSettingsChild("keyboard", () => setKeys(false))],
      [
        settings,
        () => {
          if (settingsQuery) setSettingsQuery("");
          else if (
            settingsSection &&
            (windowWidth < 820 || windowFontScale >= 1.5)
          )
            setSettingsSection(null);
          else setSettings(false);
        },
      ],
      [
        boostsOpen,
        () => closeSettingsChild("boosts", () => setBoostsOpen(false)),
      ],
      [
        bookmarkManager,
        () => closeSettingsChild("bookmarks", () => setBookmarkManager(false)),
      ],
    ];
    const closeTopModal = () => {
      for (const [open, close] of modals) {
        if (open) {
          close();
          return true;
        }
      }
      return false;
    };
    const dismissTop = () => fullscreen.dismiss(closeTopModal);
    const syncModalCapture = () =>
      platform.setChromeModalActive?.(
        modals.some(([open]) => open) || !!fullscreen.tabId || isLittleArc
      );
    const dismissChrome = () => {
      if (dismissTop()) return true;
      if (isLittleArc) {
        closeLittleArc();
        return true;
      }
      return false;
    };
    registry.register("chrome.dismiss", dismissChrome);
    syncModalCapture();
    const focusSubscription = DeviceEventEmitter.addListener(
      "BrowserWindowFocus",
      (event: { focused: boolean }) => {
        if (event.focused) syncModalCapture();
      }
    );
    const appSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") syncModalCapture();
      else platform.setChromeModalActive?.(false);
    });
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (dismissTop()) return true;
        if (target && browser.readerStates[target]?.active) {
          void browser.setReaderMode(target, false);
          return true;
        }
        const surface = target ? refs.current.get(target) : null;
        if (surface && navigation[target!]?.canGoBack) {
          Commands.goBack(surface);
          return true;
        }
        if (isLittleArc) {
          closeLittleArc();
          return true;
        }
        return false;
      }
    );
    return () => {
      subscription.remove();
      focusSubscription.remove();
      appSubscription.remove();
      platform.setChromeModalActive?.(false);
    };
  }, [
    permissionRequest,
    quickOpen,
    findTab,
    ctxMenuTabId,
    sidebarMenu,
    splitPickerTabId,
    newFolderOpen,
    spaceSwitcher,
    tabSwitcher,
    closeSpaces,
    historyOpen,
    palette,
    keys,
    settings,
    settingsSection,
    settingsQuery,
    windowWidth,
    windowFontScale,
    boostsOpen,
    bookmarkManager,
    target,
    navigation,
    browser.readerStates,
    browser.setReaderMode,
    fullscreen.dismiss,
    fullscreen.tabId,
    isLittleArc,
    closeLittleArc,
  ]);
  const onNavigation = (event: Navigation) => {
    const publishedTab = controller
      .getSnapshot()
      ?.tabs.find((tab) => tab.id === event.tabId && !tab.suspended);
    if (!publishedTab) return;
    if (!navigationOrder.accept(event)) return;
    if (event.loading) pipReturnLayout.navigationStarted(event.tabId);
    setNavigation((old) => ({ ...old, [event.tabId]: event }));
    setTabErrors((old) => {
      if (!old[event.tabId]) return old;
      const next = { ...old };
      delete next[event.tabId];
      return next;
    });
    // Private navigation never enters ordinary history.
    if (event.url && event.url !== NEW_TAB_URL && !publishedTab.private) {
      history.record(event.url, event.title ?? "");
    }
    run(controller.navigated(event));
  };
  const closeFind = () => {
    if (findTab && typeof platform.findClose === "function")
      platform.findClose(findTab);
    setFindTab(null);
    setFindResult(null);
  };
  const clearSidebarDropBounds = () => {
    favoritesRowBounds.current = null;
    pinnedSectionBounds.current = null;
    tabListBounds.current = null;
    ordinarySectionBounds.current = null;
    panelSectionBounds.current = null;
    sidebarRowBounds.current.clear();
  };
  const measurePanes = () => {
    const epoch = ++sidebarDropEpoch.current;
    clearSidebarDropBounds();
    panesRef.current?.measureInWindow((x, y, width, height) => {
      paneBounds.current = { x, y, width, height };
    });
    // Retained expanded refs can still report their previous native bounds.
    // Only the currently active expanded sidebar may accept sidebar drops.
    if (!sidebarDropActive.current) return;
    const current = () =>
      sidebarDropActive.current && sidebarDropEpoch.current === epoch;
    const measureSidebar = (
      ref: { current: React.ElementRef<typeof View> | null },
      accept: (bounds: Bounds) => void
    ) => {
      const view = ref.current;
      view?.measureInWindow((x, y, width, height) => {
        if (current() && ref.current === view && width > 0 && height > 0)
          accept({ x, y, width, height });
      });
    };
    measureSidebar(favoritesRowRef, (bounds) => {
      favoritesRowBounds.current = bounds;
    });
    measureSidebar(tabListRef, (bounds) => {
      tabListBounds.current = bounds;
    });
    measureSidebar(pinnedSectionRef, (bounds) => {
      pinnedSectionBounds.current = bounds;
    });
    measureSidebar(ordinarySectionRef, (bounds) => {
      ordinarySectionBounds.current = bounds;
    });
    measureSidebar(panelSectionRef, (bounds) => {
      panelSectionBounds.current = bounds;
    });
    sidebarRowRefs.current.forEach((row, id) => {
      row.measureInWindow((x, y, width, height) => {
        if (
          current() &&
          sidebarRowRefs.current.get(id) === row &&
          width > 0 &&
          height > 0
        )
          sidebarRowBounds.current.set(id, { x, y, width, height });
      });
    });
  };
  const within = (x: number, y: number, bounds: Bounds | null) =>
    !!bounds &&
    x >= bounds.x &&
    x <= bounds.x + bounds.width &&
    y >= bounds.y &&
    y <= bounds.y + bounds.height;
  const sidebarDestination = (x: number, y: number) => {
    if (!sidebarDropActive.current || !state) return;
    const hit = (key: string) => within(x, y, sidebarRowBounds.current.get(key) ?? null);
    if (hit("space-strip")) {
      const space = state.workspaces.find((item) => hit(`space:${item.id}`));
      if (space && space.id !== state.activeWorkspaceId)
        return { kind: "space" as const, id: space.id, name: space.name };
    }
    if (within(x, y, tabListBounds.current) && within(x, y, pinnedSectionBounds.current)) {
      const folder = state.bookmarkFolders?.find((item) =>
        item.workspaceId === state.activeWorkspaceId && hit(`folder:${item.id}`)
      );
      if (folder) return { kind: "folder" as const, id: folder.id, name: folder.title };
    }
  };
  const moveTabToSpace = (tabId: string, workspaceId: string) => {
    run(controller.setTabWorkspace(tabId, workspaceId).then((snapshot) => {
      setSplitLayout(null);
      setFocused(snapshot.activeTabId ?? null);
    }));
  };
  const pinToFolder = (tabId: string, folderId: string) => {
    run(controller.pinToFolder(tabId, folderId).then((snapshot) => {
      setExpandedFolders(current => expandFolderPath(current, snapshot.bookmarkFolders ?? [], folderId));
    }));
  };
  const favoriteDrop = (x: number, y: number, bookmarkId?: string) =>
    sidebarDropActive.current && within(x, y, favoritesRowBounds.current) &&
    !sidebar.looseBookmarks.some(bookmark => bookmark.id === bookmarkId);
  // Drag ghost follows the finger from its center (half of appStyles
  // dragGhost, 144×36 — keep the two in sync).
  const ghostCenter = (x: number, y: number) => ({ x: x - 72, y: y - 18 });
  const beginDrag = (tabId: string, title: string, x: number, y: number) => {
    dragFrames.cancel();
    measurePanes();
    const preview: DragPreview = {
      tabId,
      title,
      zone: null,
      targetId: target ?? null,
      layout: validSplit,
      reorderIndex: null,
    };
    dragLifecycle.begin(preview);
    setDrag(preview);
    ghostPosition.setValue(ghostCenter(x, y));
    ghostOpacity.stopAnimation();
    ghostScale.stopAnimation();
    ghostOpacity.setValue(0);
    ghostScale.setValue(reducedMotion ? 1 : 0.96);
    Animated.parallel([
      Animated.timing(ghostOpacity, {
        toValue: 1,
        duration: reducedMotion ? 0 : motionTokens.micro,
        useNativeDriver: true,
      }),
      Animated.timing(ghostScale, {
        toValue: 1,
        duration: reducedMotion ? 0 : motionTokens.micro,
        easing: easing.enter,
        useNativeDriver: true,
      }),
    ]).start();
  };
  const renderDrag = ({ x, y }: { x: number; y: number }) => {
    ghostPosition.setValue(ghostCenter(x, y));
    const zone = paneBounds.current
      ? dropZoneAt({ x, y }, paneBounds.current)
      : null;
    setDrag((current) => {
      if (!current) return current;
      // Panels only ever reorder their own section; pane zones and the
      // favorites row must not light up under a panel drag.
      const tabId = current.tabId;
      const tab = state?.tabs.find((item) => item.id === tabId);
      if (tab?.panel) {
        return current.zone === null && current.reorderIndex === null
          ? current
          : { ...current, zone: null, reorderIndex: null };
      }
      const destination = sidebarDestination(x, y);
      if (destination && tab && (destination.kind === "space" || !tab.private)) {
        return current.destination === destination.name
          ? current
          : { ...current, zone: null, reorderIndex: null, destination: destination.name };
      }
      if (current.destination) current = { ...current, destination: undefined };
      if (favoriteDrop(x, y, tab?.bookmarkId)) {
        const row = favoritesRowBounds.current!;
        const tiles = sidebar.favorites
          .map((tab) => favoriteLayouts.current.get(tab.id))
          .filter((tile): tile is TileBounds => !!tile);
        const index = favoriteDropIndex(
          x - row.x,
          y - row.y + favoriteScrollOffset.current,
          tiles
        );
        return current.reorderIndex === index
          ? current
          : { ...current, zone: null, reorderIndex: index };
      }
      return current.zone === zone && current.reorderIndex === null
        ? current
        : { ...current, zone, reorderIndex: null };
    });
  };
  useLayoutEffect(() => {
    dragFrames.setConsumer(renderDrag);
  });
  const moveDrag = (x: number, y: number) => dragFrames.push({ x, y });
  const finishDrag = (x: number, y: number) => {
    dragFrames.flush({ x, y });
    const released = dragLifecycle.release();
    if (!released) return;
    const drag = released.value;
    if (paneBounds.current) {
      const draggedTab =
        drag.tabId.startsWith("bookmark:") || !state
          ? undefined
          : state.tabs.find((t) => t.id === drag.tabId);
      const inFavorites = favoriteDrop(x, y, draggedTab?.bookmarkId);
      const inTabList =
        sidebarDropActive.current && within(x, y, tabListBounds.current);
      const inPinned = inTabList && within(x, y, pinnedSectionBounds.current);
      const inOrdinary =
        inTabList &&
        !!ordinarySectionBounds.current &&
        y >= ordinarySectionBounds.current.y;
      const destination = sidebarDestination(x, y);
      if (draggedTab?.panel && state) {
        // Panels never split a pane or join the tab sections — dropping
        // inside their own section reorders the panel list, anything else
        // cancels. Indices are absolute in the tabs vec, so the order
        // persists through restart and the session pipeline like tab order.
        if (
          sidebarDropActive.current &&
          within(x, y, panelSectionBounds.current)
        ) {
          const rows = state.tabs
            .filter(
              (tab) =>
                tab.panel && tab.workspaceId === state.activeWorkspaceId
            )
            .flatMap((tab) => {
              const bounds = sidebarRowBounds.current.get(tab.id);
              return bounds
                ? [{ id: tab.id, y: bounds.y, height: bounds.height }]
                : [];
            });
          const index = sidebarTabMoveIndex(
            state.tabs,
            draggedTab.id,
            y,
            rows
          );
          const from = state.tabs.findIndex((tab) => tab.id === draggedTab.id);
          if (index !== null && index !== from) {
            haptic("click");
            run(controller.moveTab(draggedTab.id, index));
          }
        }
      } else if (destination && draggedTab) {
        if (destination.kind === "space") moveTabToSpace(draggedTab.id, destination.id);
        else if (!draggedTab.private) pinToFolder(draggedTab.id, destination.id);
      } else if (
        draggedTab &&
        state &&
        (inFavorites || inPinned || (inOrdinary && !(draggedTab.pinned && draggedTab.bookmarkId)))
      ) {
        const region = inFavorites
          ? "favorites"
          : inPinned
          ? "pinned"
          : "ordinary";
        const change = sidebarDropChange(draggedTab, region);
        let mutation: Promise<unknown> = Promise.resolve();
        if (change) haptic("click");
        if (change === "favorite")
          mutation = controller.setFavorite(draggedTab.id, true);
        if (change === "unfavorite")
          mutation = controller.setFavorite(draggedTab.id, false);
        if (change === "pin")
          mutation = controller.setPinned(draggedTab.id, true);
        if (change === "unpin")
          mutation = controller.setPinned(draggedTab.id, false);
        let index: number | null = null;
        if (inFavorites) {
          const grid = favoritesRowBounds.current!;
          const tiles = sidebar.favorites
            .map((tab) => favoriteLayouts.current.get(tab.id))
            .filter((tile): tile is TileBounds => !!tile);
          const slot = favoriteDropIndex(
            x - grid.x,
            y - grid.y + favoriteScrollOffset.current,
            tiles
          );
          index = favoriteMoveIndex(
            state.tabs,
            draggedTab.id,
            slot,
            sidebar.favorites.map((tab) => tab.id)
          );
        } else {
          const rows = state.tabs
            .filter(
              (tab) =>
                tab.workspaceId === state.activeWorkspaceId &&
                !tab.favorite &&
                (inPinned ? !!tab.pinned : !tab.pinned)
            )
            .flatMap((tab) => {
              const bounds = sidebarRowBounds.current.get(tab.id);
              return bounds
                ? [{ id: tab.id, y: bounds.y, height: bounds.height }]
                : [];
            });
          index = sidebarTabMoveIndex(state.tabs, draggedTab.id, y, rows);
        }
        const from = state.tabs.findIndex((tab) => tab.id === draggedTab.id);
        run(
          mutation.then(() =>
            index !== null && index !== from
              ? controller.moveTab(draggedTab.id, index)
              : undefined
          )
        );
      } else {
        const zone = dropZoneAt({ x, y }, paneBounds.current);
        const targetId = drag.targetId;
        if (zone && targetId) {
          const layoutFor = (tabId: string) =>
            commitSplitDrop(drag.layout, tabId, targetId, zone);
          const commit = (tabId: string) => {
            const next = layoutFor(tabId);
            if (!next) return;
            run(
              controller.activate(tabId, [next.first, next.second]).then(() => {
                setSplitLayout(next);
                setFocused(tabId);
              })
            );
          };
          if (drag.tabId.startsWith("bookmark:")) {
            run(
              controller
                .openBookmark(
                  drag.tabId.slice("bookmark:".length),
                  (snapshot) => {
                    const next = snapshot.activeTabId
                      ? layoutFor(snapshot.activeTabId)
                      : null;
                    return next
                      ? [next.first, next.second]
                      : snapshot.activeTabId
                      ? [snapshot.activeTabId]
                      : [];
                  }
                )
                .then((snapshot) => {
                  if (!snapshot.activeTabId) return;
                  setSplitLayout(layoutFor(snapshot.activeTabId));
                  setFocused(snapshot.activeTabId);
                })
            );
          } else commit(drag.tabId);
        }
      }
    }
    Animated.parallel([
      Animated.timing(ghostOpacity, {
        toValue: 0,
        duration: reducedMotion ? 0 : motionTokens.micro,
        useNativeDriver: true,
      }),
      Animated.timing(ghostScale, {
        toValue: 0.97,
        duration: reducedMotion ? 0 : motionTokens.micro,
        useNativeDriver: true,
      }),
    ]).start(() => {
      if (dragLifecycle.finish(released.id)) setDrag(null);
    });
  };
  const cancelDrag = () => {
    dragFrames.cancel();
    dragLifecycle.cancel();
    ghostOpacity.stopAnimation();
    ghostScale.stopAnimation();
    ghostOpacity.setValue(0);
    setDrag(null);
  };
  useEffect(() => {
    if (reducedMotion) {
      dragFrames.cancel();
      ghostOpacity.stopAnimation();
      ghostScale.stopAnimation();
      dragLifecycle.cancel();
      ghostOpacity.setValue(0);
      ghostScale.setValue(1);
      setDrag(null);
    }
    return () => {
      ghostOpacity.stopAnimation();
      ghostScale.stopAnimation();
    };
  }, [reducedMotion, ghostOpacity, ghostScale, dragLifecycle]);
  // Sidebar drag-resize: direct manipulation like Arc's resizable sidebar.
  // The PanResponder identity stays stable for the whole gesture; the width
  // at grant is captured once and the delta applies per move.
  const sidebarWidthRef = useRef(sidebarLimits.width);
  const resizeSidebarTo = (width: number) => {
    if (!uiHydrated || !Number.isFinite(width)) return;
    const next = clampSidebarWidth(width, sidebarLimits.max);
    // A click or outward drag at the display cap must not erase the saved width.
    if (next !== sidebarWidthRef.current) {
      sidebarWidthRef.current = next;
      updateUi({ type: "setSidebarWidth", width: next });
    }
  };
  useLayoutEffect(() => {
    sidebarFrames.setConsumer(resizeSidebarTo);
  });
  useLayoutEffect(() => {
    sidebarWidthRef.current = sidebarLimits.width;
  }, [sidebarLimits.width]);
  const resizeOrigin = useRef({ x: 0, width: 0 });
  const dividerSpace = state?.activeWorkspaceId;
  const sameSplit = (a: SplitLayout | null, b: SplitLayout | null) =>
    !!a &&
    !!b &&
    a.first === b.first &&
    a.second === b.second &&
    a.orientation === b.orientation;
  useLayoutEffect(() => {
    dividerFrames.setConsumer(({ owner, ratio }) => {
      if (
        dividerOwner.current !== owner ||
        !sameSplit(validSplitRef.current, owner)
      )
        return;
      setSplitLayout((current) =>
        sameSplit(current, owner) && current!.ratio !== ratio
          ? { ...current!, ratio }
          : current
      );
    });
  });
  useLayoutEffect(() => {
    dividerFrames.cancel();
    dividerOwner.current = null;
  }, [
    dividerSpace,
    validSplit?.first,
    validSplit?.second,
    validSplit?.orientation,
    dividerFrames,
  ]);
  useEffect(
    () => () => {
      dragFrames.cancel();
      sidebarFrames.cancel();
      dividerFrames.cancel();
    },
    [dragFrames, sidebarFrames, dividerFrames]
  );
  const sidebarResize = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          sidebarFrames.cancel();
          resizeOrigin.current = {
            x: event.nativeEvent.pageX,
            width: sidebarWidthRef.current,
          };
        },
        // Gesture coordinates and sidebar width are both dp; frame preferences alone use physical px.
        onPanResponderMove: (event) =>
          sidebarFrames.push(
            resizeOrigin.current.width +
              event.nativeEvent.pageX -
              resizeOrigin.current.x
          ),
        onPanResponderRelease: (event) =>
          sidebarFrames.flush(
            resizeOrigin.current.width +
              event.nativeEvent.pageX -
              resizeOrigin.current.x
          ),
        onPanResponderTerminate: () => sidebarFrames.cancel(),
      }),
    [sidebarFrames]
  );
  const dividerPanResponder = useMemo(() => {
    const ratioAt = (pageX: number, pageY: number) => {
      const owner = dividerOwner.current;
      const bounds = paneBounds.current;
      if (!owner || !bounds || !sameSplit(validSplitRef.current, owner))
        return null;
      const ratio =
        owner.orientation === "horizontal"
          ? (pageX - bounds.x) / bounds.width
          : (pageY - bounds.y) / bounds.height;
      return Number.isFinite(ratio) ? { owner, ratio } : null;
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        dividerFrames.cancel();
        dividerOwner.current = validSplitRef.current;
        measurePanes();
      },
      onPanResponderRelease: (event) => {
        const sample = ratioAt(
          event.nativeEvent.pageX,
          event.nativeEvent.pageY
        );
        if (!sample) {
          dividerFrames.cancel();
          dividerOwner.current = null;
          return;
        }
        if (sample.ratio < 0.15 || sample.ratio > 0.85) {
          dividerFrames.cancel();
          // The latest ratio may have replaced the grant object. Only this
          // exact released layout may collapse after activation completes.
          const releasedLayout = validSplitRef.current;
          const survivor =
            sample.ratio < 0.15 ? sample.owner.second : sample.owner.first;
          setFocused(survivor);
          run(
            controller.activate(survivor, [survivor]).then(() => {
              setSplitLayout((layout) =>
                layout === releasedLayout ? null : layout
              );
            })
          );
        } else
          dividerFrames.flush({
            ...sample,
            ratio: clampSplitRatio(sample.ratio),
          });
        dividerOwner.current = null;
      },
      onPanResponderMove: (event) => {
        const sample = ratioAt(
          event.nativeEvent.pageX,
          event.nativeEvent.pageY
        );
        if (sample)
          dividerFrames.push({
            ...sample,
            ratio: clampSplitRatio(sample.ratio),
          });
      },
      onPanResponderTerminate: () => {
        dividerFrames.cancel();
        dividerOwner.current = null;
      },
    });
  }, [dividerFrames]);
  const renderSurface = (id: string, url: string) => (
    <Surface
      key={id}
      ref={(ref) => {
        if (ref) return registerSurfaceRef(refs.current, id, ref);
      }}
      className={c.surface}
      tabId={id}
      initialUrl={url}
      active={id === target}
      pullToRefreshDisabled={
        overlayOpen ||
        bodyBlocking ||
        !!permissionRequest ||
        quickOpenEdit ||
        selectionMode ||
        fullscreenTabId === id ||
        url === NEW_TAB_URL
      }
      canEdgeBack={
        !!navigation[id]?.canGoBack || !!browser.readerStates[id]?.active
      }
      canEdgeForward={!!navigation[id]?.canGoForward}
      edgeSwipeDisabled={
        overlayOpen ||
        bodyBlocking ||
        !!permissionRequest ||
        quickOpenEdit ||
        selectionMode ||
        fullscreenTabId === id ||
        url === NEW_TAB_URL
      }
      refreshAccentColor={theme.accentStrong}
      refreshSurfaceColor={theme.surfaceElevated}
      onNavigation={(e) => onNavigation(e.nativeEvent)}
      onFocused={(e) => {
        setFocused(e.nativeEvent.tabId);
      }}
      onEdgeNavigate={(e) => {
        const { tabId: eventTabId, direction } = e.nativeEvent;
        setFocused(eventTabId);
        haptic("click");
        if (direction === "back") {
          if (browser.readerStates[eventTabId]?.active) {
            void browser.setReaderMode(eventTabId, false);
            return;
          }
          const ref = refs.current.get(eventTabId);
          if (ref) Commands.goBack(ref);
          return;
        }
        if (direction === "forward") {
          const ref = refs.current.get(eventTabId);
          if (ref) Commands.goForward(ref);
        }
      }}
    />
  );
  // Outer frame per side in dp from the user's px preferences (Settings →
  // Layout): the whole chrome floats on the mat instead of touching the
  // edges. The left side defaults to none so the sidebar hugs the edge.
  const framePxToDp = (v: number) => v / PixelRatio.get();
  const frameStyle = {
    paddingLeft: framePxToDp(ui.framePx.left),
    paddingRight: framePxToDp(ui.framePx.right),
    paddingTop: Math.max(0, framePxToDp(ui.framePx.top) - (safeInsets.top > 0 ? 6 : 0)),
    paddingBottom: framePxToDp(ui.framePx.bottom),
  };
  const newTabVisibleHeight =
    (inputViewport.visibleHeight || windowHeight - keyboardInset) -
    (dockedBarVisible && keyboardInset > 0
      ? safeInsets.bottom + frameStyle.paddingBottom + phoneSize.toolbar
      : 0);
  const canvasToolbarFrameDp =
    !contentFullscreen && !isLittleArc
      ? frameStyle.paddingLeft + frameStyle.paddingRight
      : 0;
  const toolbarControls = (inSidebar: boolean) => {
    const compact = compactWindow && !inSidebar;
    const { actions, showReader } = compact
      ? compactToolbarItems(extensionActions, {
          width: windowWidth - safeInsets.left - safeInsets.right,
          frame: canvasToolbarFrameDp,
          toolbar: ui.toolbar,
          bottom: bottomChrome,
          canToggleReader,
        })
      : { actions: extensionActions, showReader: true };
    return ui.toolbar.map(({ id, visible }) => {
      if (!visible) return null;
      switch (id) {
        case "back":
          return <IconButton key={id} label={tr("chrome.back")} icon="back" onPress={goBack} disabled={!canGoBack} />;
        case "forward":
          return <IconButton key={id} label={tr("chrome.forward")} icon="forward" onPress={() => invoke(Commands.goForward)} disabled={!canGoForward} />;
        case "reload":
          return <IconButton key={id} label={tr(targetLoading ? "chrome.stop" : "chrome.reload")}
            icon={targetLoading ? "close" : "reload"}
            onPress={() => invoke(targetLoading ? Commands.stop : Commands.reload)} />;
        case "address": {
          const address = <AddressTrigger compact={!inSidebar} url={addressValue}
            security={target ? browser.security[target] : undefined}
            onPress={() => openLocationEditor("touch")} />;
          return (
            <React.Fragment key={id}>
              {inSidebar ? <View className="flex-1 min-w-[100px]">{address}</View> : address}
              {showReader && (
                <IconButton label={tr(readerActive ? "chrome.readerModeExit" : "chrome.readerMode")}
                  icon="reader" onPress={toggleReaderMode} disabled={!canToggleReader} active={readerActive} />
              )}
            </React.Fragment>
          );
        }
        case "extensions":
          return <ExtensionActionsBar key={id} actions={actions} onOpen={openExtensionAction} />;
        case "split":
          return <IconButton key={id} label={tr(validSplit ? "chrome.unsplitButton" : "chrome.split")}
            icon="split" onPress={toggleSplit} disabled={!validSplit && !splitCandidate} />;
      }
    });
  };
  const toolbarPeekControls = toolbarPeek ? peekToolbar(ui.toolbar) : [];
  // While a sheet is open the whole body behind it stops receiving touches
  // at the native level — a JS responder on the overlay alone doesn't stop
  // the GeckoView from scrolling/taking selection underneath. The flip is
  // DELAYED past the popup entrance: committing it in the same frame as the
  // sheet mount produced a one-frame full-screen white flash on ⌘T.
  const [bodyBlocking, setBodyBlocking] = useState(false);
  useEffect(() => {
    // Both flips wait out the sheet transition: committing pointerEvents in
    // the same frame as the sheet mount/exit flashed the GeckoView frame.
    if (reducedMotion) {
      setBodyBlocking(overlayOpen);
      return;
    }
    const id = setTimeout(
      () => setBodyBlocking(overlayOpen),
      overlayOpen ? motionTokens.split : motionTokens.fade + 60
    );
    return () => clearTimeout(id);
  }, [overlayOpen, reducedMotion]);
  const renderSidebarTab = (tab: NonNullable<typeof state>["tabs"][number]) => {
    const selected = selectionMode
      ? selectedTabIds.has(tab.id)
      : splitPaneIds.includes(tab.id) && !tab.suspended;
    return (
      <View
        key={tab.id}
        ref={(view) => {
          if (view) sidebarRowRefs.current.set(tab.id, view);
          else sidebarRowRefs.current.delete(tab.id);
        }}
        className={cn(
          rowVariants({
            density: "tab",
            selected,
          }),
          c.tab
        )}
      >
        <DragSource
          reducedMotion={reducedMotion}
          accessibilityLabel={`${tr(
            tab.private
              ? "chrome.privateTab"
              : tab.pinned
              ? "chrome.pinnedTab"
              : "chrome.tab"
          )} ${tabLabel(tab)}${
            selectionMode && selectedTabIds.has(tab.id)
              ? `, ${tr("chrome.tabSelected")}`
              : ""
          }`}
          className={c.tabDrag}
          onPress={() =>
            selectionMode ? toggleTabSelection(tab.id) : revealTab(tab.id)
          }
          onDragStart={(x, y) => beginDrag(tab.id, tabLabel(tab), x, y)}
          onDragMove={moveDrag}
          onDragRelease={finishDrag}
          onDragCancel={cancelDrag}
          onLongPress={(x, y) => openTabMenu(tab.id, x, y)}
        >
          <View className={c.tabFavicon}>
            {selectionMode ? (
              selectedTabIds.has(tab.id) ? (
                <ChromeIcon className={cn("size-[15px]", "text-ink")} name="check" />
              ) : (
                <View className="size-[14px] rounded-[4px] border-2 border-ink-muted" />
              )
            ) : playing.includes(tab.id) ? (
              <ChromeIcon className={cn("size-[13px]")} name="play" />
            ) : (
              // Private tabs use a local fallback: nothing about the
              // visit may reach the shared disk cache.
              <Favicon
                url={tab.url}
                fallback="globe"
                size={14}
                radius={4}
                persist={!tab.private}
              />
            )}
          </View>
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.35}
            className={cn(
              c.tabTitle,
              selected ? "text-ink font-medium" : "text-ink-muted font-normal"
            )}
          >
            {tabLabel(tab)}
          </Text>
          {!!validSplit && splitPaneIds.includes(tab.id) && (
            <ChromeIcon
              className={cn("size-[13px]", "text-ink-muted")}
              name="split"
            />
          )}
          {windowedTabs.includes(tab.id) && (
            <ChromeIcon
              className={cn("size-[13px]", "text-ink-muted")}
              name="window"
            />
          )}
        </DragSource>
        {!selectionMode && (
          <SidebarPressable
            accessibilityRole="button"
            accessibilityLabel={tr("chrome.closeNamedTab", {
              name: tabLabel(tab),
            })}
            accessibilityState={{ disabled: !!tab.suspended }}
            disabled={!!tab.suspended}
            hitSlop={hitSlopForTarget(26)}
            className={cn(
              c.tabClose,
              tab.suspended && c.disabled,
              "active:bg-field-on-chrome"
            )}
            onPress={() => closeTab(tab.id)}
          >
            <ChromeIcon
              className={cn(
                "size-[12px]",
                selected ? "text-ink-muted" : "text-ink-faint opacity-55"
              )}
              name="close"
            />
          </SidebarPressable>
        )}
      </View>
    );
  };
  // Panel rows share the tab row anatomy: a tap selects the panel view, a
  // long-press-then-move drag reorders the panel list (dropped inside the
  // section only — panels never activate, split, or join the tab sections).
  const renderPanelRow = (tab: NonNullable<typeof state>["tabs"][number]) => {
    const selected = ui.sidebarPanelId === tab.id;
    return (
      <View
        key={tab.id}
        ref={(view) => {
          if (view) sidebarRowRefs.current.set(tab.id, view);
          else sidebarRowRefs.current.delete(tab.id);
        }}
        className={cn(rowVariants({ density: "tab", selected }), c.tab)}
      >
        <DragSource
          reducedMotion={reducedMotion}
          accessibilityLabel={tr("chrome.panelLabel", {
            name: tabLabel(tab),
          })}
          accessibilityState={{ selected }}
          className={c.tabDrag}
          onPress={() => openPanelView(tab.id)}
          onDragStart={(x, y) => beginDrag(tab.id, tabLabel(tab), x, y)}
          onDragMove={moveDrag}
          onDragRelease={finishDrag}
          onDragCancel={cancelDrag}
        >
          <View className={c.tabFavicon}>
            <Favicon
              url={tab.url}
              fallback="globe"
              size={14}
              radius={4}
              persist={!tab.private}
            />
          </View>
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={1.35}
            className={cn(
              c.tabTitle,
              selected ? "text-ink font-medium" : "text-ink-muted font-normal"
            )}
          >
            {tabLabel(tab)}
          </Text>
          {tab.private && (
            <ChromeIcon
              className={cn("size-[12px]", "text-accent-strong")}
              name="private"
            />
          )}
        </DragSource>
        <SidebarPressable
          accessibilityRole="button"
          accessibilityLabel={tr("chrome.closePanel", {
            name: tabLabel(tab),
          })}
          hitSlop={hitSlopForTarget(26)}
          className={cn(c.tabClose, "active:bg-field-on-chrome")}
          onPress={() => removePanel(tab.id)}
        >
          <ChromeIcon
            className={cn(
              "size-[12px]",
              selected ? "text-ink-muted" : "text-ink-faint opacity-55"
            )}
            name="close"
          />
        </SidebarPressable>
      </View>
    );
  };
  const renderRailFolder = (item: SidebarFolder): React.ReactNode => (
    <View key={item.folder.id}>
      <SidebarFolderItem
        title={item.folder.title}
        count={item.pageCount}
        open={
          sidebarMenu?.kind === "folderPages" &&
          sidebarMenu.id === item.folder.id
        }
        collapsed
        containsFocused={item.containsFocused}
        contextOpen={
          sidebarMenu?.kind === "folder" && sidebarMenu.id === item.folder.id
        }
        onPress={() =>
          setSidebarMenu({ kind: "folderPages", id: item.folder.id })
        }
        onContextMenu={(x, y) =>
          setSidebarMenu({
            kind: "folder",
            id: item.folder.id,
            anchor: { x, y },
          })
        }
      />
      {item.children.map(renderRailFolder)}
    </View>
  );
  const renderSidebarFolderTree = (
    item: SidebarFolder,
    depth = 0
  ): React.ReactNode => {
    const open = expandedFolders.has(item.folder.id);
    const { folder, bookmarks, visibleBookmarks, containsFocused, children } =
      item;
    return (
      <View key={folder.id}>
        <View ref={dropRow(`folder:${folder.id}`)} collapsable={false}>
        <SidebarFolderItem
          title={folder.title}
          depth={depth}
          count={item.pageCount}
          open={open}
          containsFocused={containsFocused}
          onPress={() => toggleFolder(folder.id)}
          contextOpen={
            sidebarMenu?.kind === "folder" && sidebarMenu.id === folder.id
          }
          onContextMenu={(x, y) =>
            setSidebarMenu({
              kind: "folder",
              id: folder.id,
              anchor: { x, y },
            })
          }
        />
        </View>
        <FolderDisclosure open={open} reducedMotion={reducedMotion}>
          <View className={cn("gap-[2px]", depth < 3 && "ml-sm border-l-hairline-width border-l-hairline-on-chrome pl-xs mb-xs")}>
            {children.map((child) => renderSidebarFolderTree(child, depth + 1))}
            {visibleBookmarks.map((bookmark) =>
              bookmarkTreeRow(bookmark, true)
            )}
            {bookmarks.length === 0 && children.length === 0 && (
              <Text className={c.emptyFolder}>{tr("chrome.emptyFolder")}</Text>
            )}
          </View>
        </FolderDisclosure>
      </View>
    );
  };
  const createSpace = () =>
    run(
      controller
        .workspace(`Space ${(state?.workspaces.length ?? 0) + 1}`)
        .then((snapshot) => {
          setSplitLayout(null);
          setFocused(snapshot.activeTabId ?? null);
        })
    );
  const sidebarActions = (): MenuItem[] => {
    if (!sidebarMenu) return [];
    if (sidebarMenu.kind === "create")
      return [
        {
          id: "new-tab",
          label: tr("chrome.newTab"),
          icon: "plus",
          onPress: () => openQuickOpen("touch"),
        },
        {
          id: "new-folder",
          label: tr("chrome.newFolder"),
          icon: "folder",
          onPress: () => {
            setFolderName("");
            setNewFolderParent("");
          },
        },
        {
          id: "new-space",
          label: tr("chrome.newSpace"),
          icon: "space",
          onPress: createSpace,
        },
        {
          id: "favorite",
          label: tr("chrome.addFavorite"),
          icon: "star",
          dividerBefore: true,
          disabled:
            !target ||
            targetUrl === NEW_TAB_URL ||
            !!state?.tabs.find((tab) => tab.id === target)?.favorite,
          onPress: () => {
            if (target) run(controller.setFavorite(target, true));
          },
        },
        {
          id: "new-panel",
          label: tr("chrome.addPanel"),
          icon: "sidebar",
          disabled: !target || targetUrl === NEW_TAB_URL,
          onPress: createPanelFromCurrent,
        },
        {
          id: "clear-unpinned",
          label: tr("command.clearUnpinned"),
          icon: "trash",
          disabled: sidebar.ordinaryTabs.length === 0,
          onPress: () => registry.execute("tabs.clearUnpinned"),
        },
        {
          id: "history",
          label: tr("chrome.history"),
          icon: "history",
          dividerBefore: true,
          onPress: () => setHistoryOpen(true),
        },
        {
          id: "downloads",
          label: tr("chrome.downloads"),
          icon: "download",
          onPress: () => {
            setSettingsQuery("");
            setSettingsSection("data");
            setSettings(true);
          },
        },
        {
          id: "find",
          label: tr("find.inPage"),
          icon: "search",
          disabled: !target || targetUrl === NEW_TAB_URL,
          onPress: () => registry.execute("find.open"),
        },
        {
          id: "share-page",
          label: tr("chrome.sharePage"),
          icon: "link",
          disabled: !target || targetUrl === NEW_TAB_URL,
          onPress: () => {
            void platform.shareUrl(targetUrl).catch((error) =>
              setError(String(error))
            );
          },
        },
        {
          id: "desktop-site",
          // State suffix follows the per-site preference, matching the
          // checked/unchecked convention other browsers show for this row.
          label: pageOrigin
            ? `${tr("chrome.desktopSite")} · ${tr(
                (browser.config?.sites.find(
                  (entry) => entry.origin === pageOrigin
                )?.desktop ?? true)
                  ? "common.on"
                  : "common.off"
              )}`
            : tr("chrome.desktopSite"),
          icon: "window",
          disabled: (() => {
            const tab = state?.tabs.find((tab) => tab.id === target);
            return (
              !tab ||
              tab.private ||
              targetUrl === NEW_TAB_URL ||
              !pageOrigin
            );
          })(),
          onPress: () => {
            if (!target || !pageOrigin) return;
            const site = browser.config?.sites.find(
              (entry) => entry.origin === pageOrigin
            );
            void browser.saveConfig(
              updateSitePreference(pageOrigin, {
                desktop: !(site?.desktop ?? true),
              })
            )
              .then(() => platform.retryTab(target))
              .catch((error) => setError(String(error)));
          },
        },
        { id: "grid", label: tr("command.grid"), icon: "split", onPress: openGrid },
        ...(gridActive && validSplit && target ? [{
          id: "detach-grid-pane", label: tr("chrome.detachGridPane"), icon: "split" as const,
          onPress: () => {
            const next = detachGridPane(validSplit, target);
            if (next) run(controller.activate(next.first, paneIds(next)).then(() => {
              setSplitLayout(next);
              setFocused(next.first);
            }));
          },
        }] : []),
        {
          id: "toolbar",
          label: tr(ui.toolbarHidden ? "chrome.showToolbar" : "chrome.hideToolbar"),
          icon: "window",
          onPress: toggleToolbar,
        },
        ...(["ko", "en", ""] as const).map(lang => ({
          id: `translate-${lang || "original"}`,
          label: tr(lang === "ko" ? "chrome.translateKo" : lang === "en" ? "chrome.translateEn" : "chrome.restoreOriginal"),
          icon: "reader" as const,
          disabled: !target || !pageOrigin,
          onPress: () => {
            if (target) void platform.translatePage(target, lang).catch(() => setError(tr("chrome.translationUnavailable")));
          },
        })),
        {
          id: "reader-mode",
          label: tr(
            readerActive ? "chrome.readerModeExit" : "chrome.readerMode"
          ),
          icon: "reader",
          disabled: !canToggleReader,
          onPress: toggleReaderMode,
        },
        {
          id: "capture-share",
          label: tr("chrome.captureShare"),
          icon: "copy",
          disabled: (() => {
            const current = state?.tabs.find((tab) => tab.id === target);
            return (
              !current ||
              current.private ||
              current.suspended ||
              current.url === NEW_TAB_URL
            );
          })(),
          onPress: () => registry.execute("browser.captureShare"),
        },
        {
          id: "picture-in-picture",
          label: tr("chrome.pip"),
          icon: "external",
          disabled: !pip.state.supported || !pip.state.allowed || !pipTab,
          onPress: enterPictureInPicture,
        },
        {
          id: "extensions",
          label: tr("chrome.extensions"),
          icon: "puzzle",
          dividerBefore: true,
          onPress: () => {
            setSettingsQuery("");
            setSettingsSection("extensions");
            setSettings(true);
          },
        },
        {
          id: "settings",
          label: tr("chrome.settings"),
          icon: "settings",
          onPress: () => setSettings(true),
        },
      ];
    if (
      sidebarMenu.kind === "bookmark" ||
      sidebarMenu.kind === "bookmarkMove"
    ) {
      const bookmark = spaceBookmarks.find(
        (item) => item.id === sidebarMenu.id
      );
      if (!bookmark) return [];
      const destinations: MenuItem[] = folderDestinations(spaceFolders)
        .filter((folder) => folder.id !== bookmark.folderId)
        .map((folder) => ({
          id: `move-${folder.id}`,
          label: tr("chrome.moveToFolder", { folder: folder.path }),
          wrapLabel: true,
          icon: "folder",
          onPress: () =>
            run(controller.bookmarkSetFolder(bookmark.id, folder.id).then(snapshot => {
              setExpandedFolders(current => expandFolderPath(current, snapshot.bookmarkFolders ?? [], folder.id));
            })),
        }));
      if (bookmark.folderId)
        destinations.push({
          id: "move-root",
          label: tr("chrome.moveOut"),
          icon: "folder",
          onPress: () => run(controller.bookmarkSetFolder(bookmark.id, "")),
        });
      if (sidebarMenu.kind === "bookmarkMove") return destinations;
      const tab = bookmarkTabs.get(bookmark.id);
      return [
        ...(tab
          ? [
              {
                id: "close",
                label: tr("chrome.closeTab"),
                icon: "close" as const,
                disabled: !!tab.suspended,
                onPress: () => closeTab(tab.id),
              },
              {
                id: "reset",
                label: tr("chrome.savedPage"),
                icon: "reload" as const,
                onPress: () => run(controller.reset(tab.id)),
              },
              {
                id: "split",
                label: tr("chrome.openSplit"),
                icon: "split" as const,
                disabled: !!tab.suspended,
                onPress: () => setSplitPickerTabId(tab.id),
              },
              {
                id: "duplicate",
                label: tr("chrome.duplicateTab"),
                icon: "copy" as const,
                onPress: () => tab.private ? createPrivateTabAndShow(tab.url) : createTabAndShow(tab.url, tab.favorite ? state?.activeWorkspaceId : tab.workspaceId),
              },
            ]
          : []),
        {
          id: "open",
          label: tr("chrome.open"),
          icon: "external",
          onPress: () => openBookmark(bookmark),
        },
        {
          id: "edit",
          label: tr("chrome.editSaved"),
          icon: "edit",
          onPress: () => editBookmark(bookmark),
        },
        {
          id: "copy",
          label: tr("chrome.copyLink"),
          icon: "copy",
          onPress: () => {
            platform.copyToClipboard(bookmark.url);
            flashNotice(tr("chrome.linkCopied"));
          },
        },
        ...destinations,
        ...(tab ? (state?.workspaces ?? []).filter((space) => space.id !== tab.workspaceId).map((space) => ({
          id: `space-${space.id}`,
          label: tr("dialog.moveSpace", { name: space.name, ro: josaRo(space.name) }),
          icon: "space" as const,
          onPress: () => moveTabToSpace(tab.id, space.id),
        })) : []),
        {
          id: "remove",
          label: tr("chrome.removePin"),
          icon: "trash",
          destructive: true,
          onPress: () => run(controller.bookmarkRemove(bookmark.id)),
        },
      ];
    }
    const folder = spaceFolders.find((item) => item.id === sidebarMenu.id);
    if (!folder) return [];
    const destinations = folderDestinations(spaceFolders, folder.id);
    if (folder.parentFolderId) destinations.unshift({ id: "", path: "" });
    return [
      {
        id: "toggle",
        label: tr(
          expandedFolders.has(folder.id)
            ? "chrome.collapseFolder"
            : "chrome.expandFolder"
        ),
        icon: "folder",
        onPress: () => toggleFolder(folder.id),
      },
      {
        id: "subfolder",
        label: tr("chrome.newSubfolder", { name: folder.title }),
        icon: "folder",
        onPress: () => {
          setFolderName("");
          setNewFolderParent(folder.id);
        },
      },
      {
        id: "rename",
        label: tr("chrome.renameFolder"),
        icon: "edit",
        onPress: () => {
          setBookmarkFolder(folder.id);
          setRenamingFolder(folder.id);
          setFolderName(folder.title);
          setBookmarkManager(true);
        },
      },
      ...destinations.map(({ id, path }) => ({
        id: `parent-${id}`,
        label: id ? tr("chrome.moveToFolder", { folder: path }) : tr("chrome.moveFolderRoot"),
        wrapLabel: true,
        icon: "folder" as const,
        onPress: () => run(controller.bookmarkFolderSetParent(folder.id, id).then(snapshot => {
          if (id) setExpandedFolders(current => expandFolderPath(current, snapshot.bookmarkFolders ?? [], id));
        })),
      })),
      {
        id: "delete",
        label: tr("chrome.removeFolder"),
        icon: "trash",
        destructive: true,
        onPress: () => run(controller.bookmarkFolderRemove(folder.id)),
      },
    ];
  };
  if (Platform.OS !== "android")
    return (
      <SafeAreaView>
        <Text>
          WKWebView BrowserSurface is reserved for Phase 2. Android POC only.
        </Text>
      </SafeAreaView>
    );
  if (!browser.ready)
    return (
      <I18nContext.Provider value={language}>
        <ThemeContext.Provider value={theme}>
          <ThemeScope theme={theme}>
            <SafeAreaView
              className={cn(
                c.app,
                "justify-center",
                "items-center",
                "p-[24px]"
              )}
            >
              <Text className={c.dialogTitle}>
                {browser.startupError
                  ? tr("chrome.startupError")
                  : tr("chrome.opening")}
              </Text>
              {!!browser.startupError && (
                <>
                  <Text className={c.dialogHelp}>{browser.startupError}</Text>
                  <Button
                    label={tr("common.retry")}
                    onPress={browser.retryStartup}
                  />
                </>
              )}
            </SafeAreaView>
          </ThemeScope>
        </ThemeContext.Provider>
      </I18nContext.Provider>
    );
  return (
    <I18nContext.Provider value={language}>
      <ThemeContext.Provider value={theme}>
        {/* Phone tier (issue #24): a compact window scales the interactive
            size tokens to the touch-target floor; tablet windows keep the
            default density. In-app Little Arc renders inside this scope.
            A detached Little Arc window keeps its own YeoyuWindow ThemeScope. */}
        <ThemeScope theme={theme} sizes={compactWindow ? phoneSize : undefined}>
          <SafeInsetsContext.Provider value={safeInsets}>
          <SafeAreaView
            className={c.app}
            style={{ backgroundColor: isLittleArc ? "transparent" : contentFullscreen ? theme.chrome : theme.paperEdge }}
            edges={contentFullscreen ? ["left", "right", "bottom"] : undefined}
          >
            {(!!error || readFailed) && !contentFullscreen && (
              <Pressable onPress={() => error ? setError("") : setReadFailed(false)}>
                <Text selectable className={c.error}>
                  {error || tr("settings.readFailed")}
                </Text>
              </Pressable>
            )}
            {!!target && !!tabErrors[target] && !contentFullscreen && (
              <View className={cn("flex-row", "items-center")}>
                <Pressable
                  className={"flex-1"}
                  onPress={() =>
                    setTabErrors((old) => {
                      if (!target) return old;
                      const next = { ...old };
                      delete next[target];
                      return next;
                    })
                  }
                >
                  <Text selectable className={c.error}>
                    {tabErrors[target]}
                  </Text>
                </Pressable>
                <Button
                  label={tr("common.retry")}
                  onPress={() => {
                    setTabErrors((old) => {
                      if (!target) return old;
                      const next = { ...old };
                      delete next[target];
                      return next;
                    });
                    invoke(Commands.reload);
                  }}
                />
              </View>
            )}
            {/* pointerEvents must not flatten/unflatten the native Gecko ancestors. */}
            {/* The column wrapper (issue #19) owns the frame padding so the
                docked phone bar floats on the same mat as the content; the
                modal gates repeat on it so the bar hides behind sheets like
                the body does. Body children keep their original depth. */}
            <View
              collapsable={false}
              className="flex-1"
              style={[
                !contentFullscreen && !isLittleArc && frameStyle,
                isLittleArc && { backgroundColor: "transparent" },
              ]}
              pointerEvents={bodyBlocking ? "none" : "auto"}
              accessibilityElementsHidden={accessibilityBlocking}
              importantForAccessibility={
                accessibilityBlocking ? "no-hide-descendants" : "auto"
              }
            >
            <View
              collapsable={false}
              className={c.body}
              style={[isLittleArc && { backgroundColor: "transparent" }]}
              pointerEvents={bodyBlocking ? "none" : "auto"}
              accessibilityElementsHidden={accessibilityBlocking}
              importantForAccessibility={
                accessibilityBlocking ? "no-hide-descendants" : "auto"
              }
            >
              {isLittleArc && (
                <AnimatedPressable
                  // Tap-outside-to-close is a pointing-device affordance;
                  // the labeled X button is the accessible close path, so the
                  // full-screen scrim must not be the first TalkBack focus.
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  className="bg-black/60 z-[1]"
                  style={[
                    {
                      position: "absolute",
                      top: -safeInsets.top,
                      bottom: -safeInsets.bottom,
                      left: -safeInsets.left,
                      right: -safeInsets.right,
                      opacity: littleArcOpacity,
                    },
                  ]}
                  onPress={closeLittleArc}
                />
              )}
              <AnimatedView
                className={cn(
                  c.sidebar,
                  (contentFullscreen || isLittleArc) && c.hidden
                )}
                style={[
                  {
                    width: sideP.interpolate({
                      inputRange: [0, 1],
                      outputRange: [size.rail, sidebarLimits.width],
                    }),
                  },
                  isLittleArc && { width: 0, display: "none" },
                ]}
              >
                {!contentFullscreen && !isLittleArc && <PaperSurface wash={hasWallpaper} />}
                <SidebarLayer
                  visible={
                    sidebarMotion.expanded && !contentFullscreen && !isLittleArc
                  }
                  active={
                    !ui.sidebarCollapsed && !contentFullscreen && !isLittleArc
                  }
                  className={cn(c.sidebarLayer, c.sidebarLayerExpanded)}
                  style={[
                    {
                      width: sidebarLimits.width,
                      opacity: sideP,
                      transform: [
                        {
                          translateX: sideP.interpolate({
                            inputRange: [0, 1],
                            outputRange: [-12, 0],
                          }),
                        },
                      ],
                    },
                  ]}
                >
                  <SidebarPressable
                    accessibilityRole="button"
                    accessibilityLabel={tr("chrome.openTabs")}
                    className={cn(c.newTab, "mb-md active:bg-field-on-chrome")}
                    onPress={() => setTabSwitcher(true)}
                  >
                    <ChromeIcon name="tabs" />
                    <Text className={c.newTabText}>{tr("chrome.openTabs")}</Text>
                  </SidebarPressable>
                  <View className={c.sidebarTop}>
                    {activePrivate && (
                      <View
                        className={c.privateBadge}
                        accessibilityLabel={tr("chrome.privateActive")}
                        accessibilityRole="text"
                      >
                        <ChromeIcon
                          className={cn("size-[13px]", "text-ink")}
                          name="private"
                        />
                        <Text className={c.privateBadgeText}>
                          {tr("chrome.private")}
                        </Text>
                      </View>
                    )}
                    <View className={cn(c.navigationRow, "flex-wrap")}>
                      <IconButton
                        label={tr("chrome.collapseSidebar")}
                        icon="sidebar"
                        onPress={toggleSidebar}
                        disabled={!uiHydrated}
                      />
                      <View className={c.navSpacer} />
                      {!ui.toolbarHidden && toolbarControls(true)}
                    </View>
                    <View
                      ref={favoritesRowRef}
                      className={c.favoritesDropTarget}
                    >
                      <ScrollView
                        className={c.favoritesScroll}
                        contentContainerClassName={c.favorites}
                        showsVerticalScrollIndicator={false}
                        onScroll={(event) => {
                          favoriteScrollOffset.current =
                            event.nativeEvent.contentOffset.y;
                        }}
                        scrollEventThrottle={16}
                      >
                        {sidebar.favorites.map((tab) => (
                          <View
                            key={tab.id}
                            style={{
                              width:
                                (sidebarLimits.width -
                                  space.xl * 2 -
                                  6 * (favoriteColumns - 1)) /
                                favoriteColumns,
                            }}
                            onLayout={(event) => {
                              favoriteLayouts.current.set(
                                tab.id,
                                event.nativeEvent.layout
                              );
                            }}
                          >
                            <DragSource
                              reducedMotion={reducedMotion}
                              accessibilityLabel={tr("chrome.favoriteLabel", {
                                name: tabLabel(tab),
                              })}
                              className={favoriteClasses({
                                selected:
                                  splitPaneIds.includes(tab.id) &&
                                  !tab.suspended,
                              })}
                              onPress={() => revealTab(tab.id)}
                              onDragStart={(x, y) =>
                                beginDrag(tab.id, tabLabel(tab), x, y)
                              }
                              onDragMove={moveDrag}
                              onDragRelease={finishDrag}
                              onDragCancel={cancelDrag}
                              onLongPress={(x, y) => openTabMenu(tab.id, x, y)}
                            >
                              {playing.includes(tab.id) ? (
                                <ChromeIcon
                                  className={cn("size-[18px]")}
                                  name="play"
                                />
                              ) : (
                                <Favicon
                                  url={tab.url}
                                  fallback={tabLabel(tab)
                                    .slice(0, 1)
                                    .toUpperCase()}
                                  size={20}
                                  radius={5}
                                />
                              )}
                            </DragSource>
                          </View>
                        ))}
                        {/* Arc-style single icon block: saved sites join the
                        favorite tiles so one grid answers "where do my
                        places live". Folder trees keep their structure. */}
                        {sidebar.looseBookmarks.map((bookmark) => {
                          const tab = bookmarkTabs.get(bookmark.id);
                          if (tab && (tab.favorite || !tab.pinned)) return null;
                          const isActive =
                            !!tab && !tab.suspended && splitPaneIds.includes(tab.id);
                          const title = bookmark.title || bookmark.url;
                          return (
                            <View
                              key={bookmark.id}
                              style={{
                                width:
                                  (sidebarLimits.width -
                                    space.xl * 2 -
                                    6 * (favoriteColumns - 1)) /
                                  favoriteColumns,
                              }}
                            >
                              {bookmarkButton(
                                bookmark,
                                isActive,
                                favoriteClasses({ selected: isActive }),
                                tab && playing.includes(tab.id) ? (
                                  <ChromeIcon
                                    className={cn("size-[18px]")}
                                    name="play"
                                  />
                                ) : (
                                  <Favicon
                                    url={tab?.url || bookmark.url}
                                    fallback={title.slice(0, 1).toUpperCase()}
                                    size={20}
                                    radius={5}
                                  />
                                )
                              )}
                            </View>
                          );
                        })}
                      </ScrollView>
                    </View>
                  </View>
                  <AnimatedView
                    ref={tabListRef}
                    className={c.tabScrollWrap}
                    style={[spaceStyle]}
                  >
                    {openPanel ? (
                    <View className={c.panelView}>
                      {/* The panel view keeps the sidebar chrome above and
                      below; only the tab list area swaps for the web panel,
                      and the panel gets its own compact navigation row. */}
                      <View className={c.navigationRow}>
                        <IconButton
                          label={tr("chrome.panelLibrary")}
                          icon="sidebar"
                          onPress={closePanelView}
                        />
                        <View className={c.navSpacer} />
                        <IconButton
                          label={tr("chrome.back")}
                          icon="back"
                          onPress={() => {
                            const ref = refs.current.get(openPanel.id);
                            if (ref) Commands.goBack(ref);
                          }}
                          disabled={!panelNav?.canGoBack}
                        />
                        <IconButton
                          label={tr("chrome.forward")}
                          icon="forward"
                          onPress={() => {
                            const ref = refs.current.get(openPanel.id);
                            if (ref) Commands.goForward(ref);
                          }}
                          disabled={!panelNav?.canGoForward}
                        />
                        <IconButton
                          label={tr(
                            panelNav?.loading ? "chrome.stop" : "chrome.reload"
                          )}
                          icon={panelNav?.loading ? "close" : "reload"}
                          onPress={() => {
                            const ref = refs.current.get(openPanel.id);
                            if (ref)
                              panelNav?.loading
                                ? Commands.stop(ref)
                                : Commands.reload(ref);
                          }}
                        />
                      </View>
                      <View className={c.panelTitleRow}>
                        <View className={c.tabFavicon}>
                          <Favicon
                            url={openPanel.url}
                            fallback="globe"
                            size={14}
                            radius={4}
                            persist={!openPanel.private}
                          />
                        </View>
                        <Text
                          numberOfLines={1}
                          maxFontSizeMultiplier={1.35}
                          className={c.panelTitle}
                        >
                          {tabLabel(openPanel)}
                        </Text>
                        {openPanel.private && (
                          <ChromeIcon
                            className={cn(
                              "size-[12px]",
                              "text-accent-strong"
                            )}
                            name="private"
                          />
                        )}
                        <SidebarPressable
                          accessibilityRole="button"
                          accessibilityLabel={tr("chrome.closePanel", {
                            name: tabLabel(openPanel),
                          })}
                          hitSlop={hitSlopForTarget(26)}
                          className={cn(
                            c.tabClose,
                            "active:bg-field-on-chrome"
                          )}
                          onPress={() => removePanel(openPanel.id)}
                        >
                          <ChromeIcon
                            className={cn(
                              "size-[12px]",
                              "text-ink-faint opacity-55"
                            )}
                            name="close"
                          />
                        </SidebarPressable>
                      </View>
                      <View className={c.panelContent}>
                        <PaneLoadBar
                          tabId={openPanel.id}
                          theme={theme}
                          reducedMotion={reducedMotion}
                        />
                        {/* Panels ride the same tab session lifecycle as any
                        tab: the registry keeps the session alive while the
                        tab exists, so hiding the view never loses the page. */}
                        <Surface
                          ref={(ref) => {
                            if (ref)
                              return registerSurfaceRef(
                                refs.current,
                                openPanel.id,
                                ref
                              );
                          }}
                          className={c.surface}
                          tabId={openPanel.id}
                          initialUrl={openPanel.url}
                          active={!ui.sidebarCollapsed && !contentFullscreen}
                          edgeSwipeDisabled
                          canEdgeBack={false}
                          canEdgeForward={false}
                          refreshAccentColor={theme.accentStrong}
                          refreshSurfaceColor={theme.surfaceElevated}
                          onNavigation={(e) => onNavigation(e.nativeEvent)}
                        />
                      </View>
                    </View>
                    ) : (
                    <FlatList
                      key={state?.activeWorkspaceId}
                      data={sidebar.ordinaryTabs}
                      keyExtractor={(tab) => tab.id}
                      renderItem={({ item }) => renderSidebarTab(item)}
                      initialNumToRender={initialSidebarRows}
                      maxToRenderPerBatch={8}
                      windowSize={3}
                      removeClippedSubviews={false}
                      className={c.tabScroll}
                      contentContainerClassName={c.tabScrollContent}
                      showsVerticalScrollIndicator={false}
                      ListHeaderComponent={
                        <View>
                          {sidebar.split && (
                            <SplitSidebarItem
                              split={sidebar.split}
                              collapsed={false}
                              open={sidebarMenu?.kind === "split"}
                              onOpen={openSplitCollection}
                            />
                          )}
                          <View
                            ref={pinnedSectionRef}
                            className={c.persistentSection}
                          >
                            <SidebarPressable
                              accessibilityRole="button"
                              accessibilityLabel={`Manage space ${
                                activeWorkspace?.name ?? "Space"
                              }`}
                              className={cn(
                                c.spaceHeader,
                                "active:opacity-pressed"
                              )}
                              onPress={() => setSpaceSwitcher(true)}
                            >
                              {activeColor ? (
                                <View
                                  className="size-[8px] rounded-full"
                                  style={{
                                    backgroundColor: activeColor,
                                  }}
                                />
                              ) : (
                                <ChromeIcon
                                  className={cn("size-[14px]", "text-ink-muted")}
                                  name="space"
                                />
                              )}
                              <Text
                                numberOfLines={1}
                                className="flex-1 text-ink-muted text-[13px] font-medium"
                              >
                                {activeWorkspace?.name ?? "Space"}
                              </Text>
                              <ChromeIcon
                                className={cn("size-[12px]", "text-ink-faint")}
                                name="chevronDown"
                              />
                            </SidebarPressable>
                            {sidebar.folders.map((folder) =>
                              renderSidebarFolderTree(folder)
                            )}
                            <SidebarSyncRegion
                              tree={syncState.tree}
                              syncing={syncState.syncing}
                              errorKind={
                                syncState.lastResult &&
                                syncState.lastResult.kind !== "ok"
                                  ? syncState.lastResult.kind
                                  : null
                              }
                              retryAfterSeconds={
                                syncState.lastResult &&
                                syncState.lastResult.kind !== "ok"
                                  ? syncState.lastResult.retryAfterSeconds
                                  : null
                              }
                              onOpenUrl={createTabInActiveMode}
                            />
                            <SidebarSyncedTabsRegion
                              devices={syncState.tabs}
                              onOpenUrl={createTabInActiveMode}
                            />
                            {sidebar.pinnedTabs.map((tab) =>
                              renderSidebarTab(tab)
                            )}
                            {sidebar.panelTabs.length > 0 && (
                              <View
                                ref={panelSectionRef}
                                className={c.privateSection}
                              >
                                <View className={c.privateHeader}>
                                  <ChromeIcon
                                    className={cn(
                                      "size-[12px]",
                                      "text-ink-faint"
                                    )}
                                    name="sidebar"
                                  />
                                  <Text
                                    numberOfLines={1}
                                    className={c.privateHeaderText}
                                  >
                                    {tr("chrome.panelTabs")}
                                  </Text>
                                </View>
                                {sidebar.panelTabs.map((tab) =>
                                  renderPanelRow(tab)
                                )}
                              </View>
                            )}
                            {privateTabs.length > 0 && (
                              <View className={c.privateSection}>
                                <View className={c.privateHeader}>
                                  <ChromeIcon
                                    className={cn(
                                      "size-[12px]",
                                      "text-accent-strong"
                                    )}
                                    name="private"
                                  />
                                  <Text
                                    numberOfLines={1}
                                    className={c.privateHeaderText}
                                  >
                                    {tr("chrome.privateTabs")}
                                  </Text>
                                  <SidebarPressable
                                    accessibilityRole="button"
                                    accessibilityLabel={tr(
                                      "chrome.privateNewTab"
                                    )}
                                    hitSlop={hitSlopForTarget(28)}
                                    className={cn(
                                      c.privateNewTab,
                                      "active:bg-field-on-chrome"
                                    )}
                                    onPress={() => createPrivateTabAndShow()}
                                  >
                                    <ChromeIcon
                                      className={cn(
                                        "size-[15px]",
                                        "text-ink-muted"
                                      )}
                                      name="plus"
                                    />
                                  </SidebarPressable>
                                </View>
                                {/* One collection across Spaces: private tabs
                                vanish with the session, wherever they were
                                opened. */}
                                {sidebar.privateTabs.map((tab) =>
                                  renderSidebarTab(tab)
                                )}
                              </View>
                            )}
                          </View>
                          <View className={c.sectionRule} />
                          <View
                            ref={ordinarySectionRef}
                            className={
                              !sidebar.ordinaryTabs.length
                                ? c.ordinarySection
                                : undefined
                            }
                          >
                            <SidebarPressable
                              accessibilityRole="button"
                              accessibilityLabel={tr("chrome.newTabIn", {
                                space: activeWorkspace?.name ?? "Space",
                              })}
                              className={cn(
                                c.newTab,
                                "active:bg-field-on-chrome"
                              )}
                              onPress={() => openQuickOpen("touch")}
                            >
                              <ChromeIcon
                                className={cn("size-[15px]", "text-ink-muted")}
                                name="plus"
                              />
                              <Text className={c.newTabText}>
                                {tr("chrome.newTab")}
                              </Text>
                            </SidebarPressable>
                          </View>
                        </View>
                      }
                    />
                    )}
                  </AnimatedView>
                  <UnikitSeparator className="bg-hairline-on-chrome mb-[4px]" />
                  <View className={c.sidebarBottom}>
                    {selectionMode ? (
                      <>
                        <IconButton
                          label={tr("common.cancel")}
                          icon="close"
                          onPress={exitSelectionMode}
                        />
                        <Text
                          numberOfLines={1}
                          accessibilityRole="text"
                          className="flex-1 text-center text-[13px] font-semibold text-ink"
                        >
                          {tr("chrome.selectionCount", {
                            count: selectedTabIds.size,
                          })}
                        </Text>
                        <IconButton
                          label={tr("chrome.selectionClose")}
                          icon="trash"
                          onPress={closeSelectedTabs}
                          disabled={
                            batchCloseTargets(
                              [...selectedTabIds],
                              state?.tabs ?? []
                            ).length === 0
                          }
                        />
                        <IconButton
                          label={tr("chrome.selectionMove")}
                          icon="space"
                          onPress={() => setSelectionMoveMenu(true)}
                        />
                      </>
                    ) : (
                      <>
                        <IconButton
                          label={tr("chrome.androidHome")}
                          icon="home"
                          onPress={goHome}
                        />
                        <ScrollView
                          ref={(view) => dropRow("space-strip")(view?.getNativeScrollRef() ?? null)}
                          horizontal
                          showsHorizontalScrollIndicator={false}
                          className={c.spaceRailScroll}
                          contentContainerClassName={c.spaceRail}
                        >
                          <View className="flex-row items-center rounded-full bg-field-on-chrome px-[3px] py-[2px] gap-[2px]">
                            {(state?.workspaces ?? []).map((workspace) => {
                              const active = workspace.id === state?.activeWorkspaceId;
                              const color = markerColor(workspace);
                              return (
                                <SidebarPressable
                                  key={workspace.id}
                                  ref={dropRow(`space:${workspace.id}`)}
                                  accessibilityRole="button"
                                  accessibilityLabel={tr("chrome.switchSpace", {
                                    space: workspace.name,
                                  })}
                                  accessibilityState={{
                                    selected: active,
                                  }}
                                  // 24dp chips, 2px apart: horizontal slop
                                  // stays in the gap; vertical slop lifts
                                  // the target (issue #24 dense-strip exception).
                                  hitSlop={spaceChipHitSlop()}
                                  className={cn(
                                    c.spaceChip,
                                    active && c.spaceChipActive,
                                    "active:opacity-pressed"
                                  )}
                                  onPress={() => switchSpace(workspace.id)}
                                  onLongPress={() => setSpaceSwitcher(true)}
                                >
                                  <View
                                    className={cn(
                                      "rounded-full",
                                      active
                                        ? "size-[8px]"
                                        : "size-[7px] opacity-60",
                                      !color &&
                                        (active ? "bg-ink" : "bg-ink-faint")
                                    )}
                                    style={
                                      color
                                        ? { backgroundColor: color }
                                        : undefined
                                    }
                                  />
                                </SidebarPressable>
                              );
                            })}
                          </View>
                        </ScrollView>
                        <IconButton
                          label={tr("chrome.settings")}
                          icon="settings"
                          onPress={() => setSettings(true)}
                        />
                        <SidebarPressable
                          accessibilityRole="button"
                          accessibilityLabel={tr("chrome.addSidebar")}
                          hitSlop={iconButtonHitSlop(compactWindow)}
                          className={cn(controlVariants({ size: "icon" }), c.iconButton)}
                          onPress={(event) =>
                            setSidebarMenu({
                              kind: "create",
                              anchor: {
                                x: event.nativeEvent.pageX,
                                y: event.nativeEvent.pageY,
                              },
                            })
                          }
                        >
                          <ChromeIcon className="size-[16px]" name="plus" />
                        </SidebarPressable>
                      </>
                    )}
                  </View>
                </SidebarLayer>
                <SidebarLayer
                  visible={
                    sidebarMotion.rail && !contentFullscreen && !isLittleArc
                  }
                  active={
                    ui.sidebarCollapsed && !contentFullscreen && !isLittleArc
                  }
                  className={cn(c.sidebarLayer, c.sidebarLayerRail, "w-[48px]")}
                  style={[
                    {
                      opacity: sideP.interpolate({
                        inputRange: [0, 1],
                        outputRange: [1, 0],
                      }),
                      transform: [
                        {
                          // Rest state (collapsed, progress 0) must sit at 0; the
                          // 24px offset only exists while expanded so the rail
                          // slides left into place during the collapse fade.
                          translateX: sideP.interpolate({
                            inputRange: [0, 1],
                            outputRange: [0, 12],
                          }),
                        },
                      ],
                    },
                  ]}
                >
                  <View className={cn(c.identityRow, c.identityRowCollapsed)}>
                    <IconButton
                      label={tr("chrome.expandSidebar")}
                      icon="sidebar"
                      onPress={toggleSidebar}
                      disabled={!uiHydrated}
                    />
                  </View>
                  <View className="items-center">
                    <IconButton label={tr("chrome.openTabs")} icon="tabs" onPress={() => setTabSwitcher(true)} />
                  </View>
                  <View className={c.tabScrollWrap}>
                    <RailList
                      key={state?.activeWorkspaceId}
                      bookmarks={
                        sidebar.looseBookmarks.length > 0 && (
                          <View className="items-center gap-[3px] pt-xs">
                            {sidebar.looseBookmarks.map((bookmark) => {
                              const tab = bookmarkTabs.get(bookmark.id);
                              if (tab && (tab.favorite || !tab.pinned))
                                return null;
                              const isActive =
                                !!tab &&
                                !tab.suspended &&
                                splitPaneIds.includes(tab.id);
                              const title = bookmark.title || bookmark.url;
                              return (
                                <ContextPressable
                                  key={bookmark.id}
                                  accessibilityRole="button"
                                  accessibilityLabel={tr(
                                    "chrome.pinnedTabLabel",
                                    {
                                      name: title,
                                    }
                                  )}
                                  accessibilityState={{
                                    selected: isActive,
                                  }}
                                  hitSlop={denseVerticalHitSlop()}
                                  className={cn(
                                    c.railItem,
                                    isActive && c.railTabActive,
                                    "active:bg-field-on-chrome"
                                  )}
                                  onPress={() =>
                                    tab
                                      ? revealTab(tab.id)
                                      : openBookmark(bookmark)
                                  }
                                  contextOpen={
                                    sidebarMenu?.kind === "bookmark" &&
                                    sidebarMenu.id === bookmark.id
                                  }
                                  onContextMenu={(x, y) =>
                                    setSidebarMenu({
                                      kind: "bookmark",
                                      id: bookmark.id,
                                      anchor: { x, y },
                                    })
                                  }
                                >
                                  <View className={c.railIcon}>
                                    {tab && playing.includes(tab.id) ? (
                                      <ChromeIcon
                                        className={cn("size-[14px]")}
                                        name="play"
                                      />
                                    ) : (
                                      <Favicon
                                        url={tab?.url || bookmark.url}
                                        fallback="globe"
                                        size={16}
                                        radius={4}
                                      />
                                    )}
                                  </View>
                                </ContextPressable>
                              );
                            })}
                            {(!!sidebar.split ||
                              sidebar.favorites.length > 0 ||
                              sidebar.folders.length > 0 ||
                              sidebar.railTabs.length > 0) && (
                              <UnikitSeparator className="w-[24px] self-center bg-hairline-on-chrome my-xs" />
                            )}
                          </View>
                        )
                      }
                      data={sidebar.railTabs}
                      keyExtractor={(tab) => tab.id}
                      renderItem={({ item: t }) => (
                        <DragSource
                          reducedMotion={reducedMotion}
                          key={t.id}
                          accessibilityLabel={tr("chrome.tabNamed", {
                            name: tabLabel(t),
                          })}
                          hitSlop={denseVerticalHitSlop()}
                          className={cn(
                            c.railItem,
                            splitPaneIds.includes(t.id) &&
                              !t.suspended &&
                              c.railTabActive
                          )}
                          onPress={() => revealTab(t.id)}
                          onDragStart={(x, y) =>
                            beginDrag(t.id, tabLabel(t), x, y)
                          }
                          onDragMove={moveDrag}
                          onDragRelease={finishDrag}
                          onDragCancel={cancelDrag}
                          onLongPress={(x, y) => openTabMenu(t.id, x, y)}
                        >
                          <View className={c.railIcon}>
                            {playing.includes(t.id) ? (
                              <ChromeIcon
                                className={cn("size-[14px]")}
                                name="play"
                              />
                            ) : (
                              <Favicon
                                url={t.url}
                                fallback="globe"
                                size={16}
                                radius={4}
                              />
                            )}
                          </View>
                        </DragSource>
                      )}
                      initialNumToRender={initialSidebarRows}
                      maxToRenderPerBatch={8}
                      windowSize={3}
                      removeClippedSubviews={false}
                      showsVerticalScrollIndicator={false}
                      header={
                        <View className={c.railHeader}>
                          {sidebar.split && (
                            <SplitSidebarItem
                              split={sidebar.split}
                              collapsed
                              open={sidebarMenu?.kind === "split"}
                              onOpen={openSplitCollection}
                            />
                          )}
                          {sidebar.favorites.map((tab) => (
                            <DragSource
                              reducedMotion={reducedMotion}
                              key={tab.id}
                              accessibilityLabel={tr(
                                "chrome.favoriteLabel",
                                {
                                  name: tabLabel(tab),
                                }
                              )}
                              hitSlop={denseVerticalHitSlop()}
                              className={cn(
                                c.railItem,
                                splitPaneIds.includes(tab.id) &&
                                  !tab.suspended &&
                                  c.railTabActive
                              )}
                              onPress={() => revealTab(tab.id)}
                              onDragStart={(x, y) =>
                                beginDrag(tab.id, tabLabel(tab), x, y)
                              }
                              onDragMove={moveDrag}
                              onDragRelease={finishDrag}
                              onDragCancel={cancelDrag}
                              onLongPress={(x, y) =>
                                openTabMenu(tab.id, x, y)
                              }
                            >
                              <View className={c.railIcon}>
                                {playing.includes(tab.id) ? (
                                  <ChromeIcon
                                    className={cn("size-[14px]")}
                                    name="play"
                                  />
                                ) : (
                                  <Favicon
                                    url={tab.url}
                                    fallback="globe"
                                    size={16}
                                    radius={4}
                                  />
                                )}
                              </View>
                            </DragSource>
                          ))}
                          {(!!sidebar.split ||
                            sidebar.favorites.length > 0 ||
                            sidebar.folders.length > 0) &&
                            sidebar.railTabs.length > 0 && (
                              <View className={c.railSeparator} />
                            )}
                          {sidebar.folders.map(renderRailFolder)}
                        </View>
                      }
                      actions={
                        <View className={c.sidebarBottomCollapsed}>
                          <UnikitSeparator className="w-[24px] self-center bg-hairline-on-chrome my-xs" />
                          <SidebarPressable
                            accessibilityRole="button"
                            accessibilityLabel={tr("chrome.openSpaces")}
                            hitSlop={iconButtonHitSlop(compactWindow)}
                            className={cn(
                              controlVariants({ size: "icon" }),
                              c.iconButton,
                              c.spaceChipActive
                            )}
                            onPress={() => setSpaceSwitcher(true)}
                          >
                            <View
                              className={cn(
                                "size-[8px] rounded-full",
                                !activeColor && "bg-ink"
                              )}
                              style={
                                activeColor
                                  ? { backgroundColor: activeColor }
                                  : undefined
                              }
                            />
                          </SidebarPressable>
                          <IconButton
                            label={tr("chrome.androidHome")}
                            icon="home"
                            onPress={goHome}
                          />
                          <IconButton
                            label={tr("chrome.settings")}
                            icon="settings"
                            onPress={() => setSettings(true)}
                          />
                          <SidebarPressable
                            accessibilityRole="button"
                            accessibilityLabel={tr("chrome.newTab")}
                            hitSlop={iconButtonHitSlop(compactWindow)}
                            className={cn(
                              controlVariants({ size: "icon" }),
                              c.iconButton
                            )}
                            onPress={() => openQuickOpen("touch")}
                            onLongPress={(event) =>
                              setSidebarMenu({
                                kind: "create",
                                anchor: {
                                  x: event.nativeEvent.pageX,
                                  y: event.nativeEvent.pageY,
                                },
                              })
                            }
                          >
                            <ChromeIcon
                              className="size-[16px]"
                              name="plus"
                            />
                          </SidebarPressable>
                        </View>
                      }
                    />
                  </View>
                </SidebarLayer>
                {!ui.sidebarCollapsed && (
                  <View
                    accessibilityRole="adjustable"
                    accessibilityLabel={tr("chrome.resizeSidebar")}
                    accessibilityHint={tr("chrome.resizeSidebarHint")}
                    accessibilityState={{ disabled: !uiHydrated }}
                    accessibilityValue={{
                      min: sidebarLimits.min,
                      max: sidebarLimits.max,
                      now: sidebarLimits.width,
                    }}
                    accessibilityActions={[
                      { name: "increment", label: tr("chrome.wider") },
                      { name: "decrement", label: tr("chrome.narrower") },
                    ]}
                    onAccessibilityAction={({ nativeEvent }) => {
                      if (nativeEvent.actionName === "increment")
                        resizeSidebarTo(
                          sidebarLimits.width + SIDEBAR_WIDTH_STEP
                        );
                      else if (nativeEvent.actionName === "decrement")
                        resizeSidebarTo(
                          sidebarLimits.width - SIDEBAR_WIDTH_STEP
                        );
                    }}
                    className={c.sidebarResizeHandle}
                    {...sidebarResize.panHandlers}
                  >
                    <View
                      pointerEvents="none"
                      className={c.sidebarResizeGrip}
                    />
                  </View>
                )}
              </AnimatedView>
              <AnimatedView
                className={cn(
                  c.content,
                  contentFullscreen && c.contentFullscreen,
                  isLittleArc && c.contentLittleArc
                )}
                style={[
                  littleArcCardStyle,
                  { opacity: contentOpacity, transform: [{ translateY: littleArcTranslateY }] },
                ]}
              >
                {isLittleArc && (
                  <Animated.View
                    {...littleArcPanResponder.panHandlers}
                    style={{
                      maxHeight: littleArcHeaderCollapsed.interpolate({
                        inputRange: [0, 1],
                        outputRange: [14 + toolbarLayerHeight(compactWindow), 14],
                      }),
                      overflow: "hidden",
                      backgroundColor: theme.surfaceElevated,
                    }}
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={
                        littleArcHeaderHidden
                          ? tr("littleArc.expandHeader")
                          : tr("littleArc.collapseHeader")
                      }
                      onPress={() => {
                        const next = !littleArcHeaderHidden;
                        littleArcHeaderHiddenRef.current = next;
                        setLittleArcHeaderHidden(next);
                        if (next) {
                          Animated.timing(littleArcHeaderCollapsed, {
                            toValue: 1,
                            duration: 200,
                            useNativeDriver: false,
                          }).start();
                        } else {
                          Animated.spring(littleArcHeaderCollapsed, {
                            toValue: 0,
                            bounciness: 4,
                            useNativeDriver: false,
                          }).start();
                        }
                      }}
                      className="h-[14px] items-center justify-center bg-surface-elevated active:opacity-60"
                    >
                      <View className="w-[36px] h-[4px] rounded-full bg-ink-muted/30" />
                    </Pressable>
                    <Animated.View
                      className={cn(
                        c.littleArcToolbar,
                        compactWindow && c.littleArcToolbarCompact
                      )}
                      style={{
                        opacity: littleArcHeaderCollapsed.interpolate({
                          inputRange: [0, 0.6, 1],
                          outputRange: [1, 0, 0],
                        }),
                        transform: [
                          {
                            translateY: littleArcHeaderCollapsed.interpolate({
                              inputRange: [0, 1],
                              outputRange: [0, -toolbarLayerHeight(compactWindow)],
                            }),
                          },
                        ],
                      }}
                    >
                      <View
                        className={cn(
                          c.compactNavigation,
                          compactWindow && c.compactNavigationCompact
                        )}
                      >
                        <IconButton
                          label={tr("chrome.back")}
                          icon="back"
                          onPress={goBack}
                          disabled={!canGoBack}
                        />
                        <IconButton
                          label={tr("chrome.forward")}
                          icon="forward"
                          onPress={() => invoke(Commands.goForward)}
                          disabled={!canGoForward}
                        />
                        <IconButton
                          label={tr(targetLoading ? "chrome.stop" : "chrome.reload")}
                          icon={targetLoading ? "close" : "reload"}
                          onPress={() =>
                            invoke(targetLoading ? Commands.stop : Commands.reload)
                          }
                        />
                        <AddressTrigger
                          compact
                          url={addressValue}
                          security={target ? browser.security[target] : undefined}
                          onPress={() => openLocationEditor("touch")}
                        />
                        <IconButton
                          label={tr(
                            readerActive
                              ? "chrome.readerModeExit"
                              : "chrome.readerMode"
                          )}
                          icon="reader"
                          onPress={toggleReaderMode}
                          disabled={!canToggleReader}
                          active={readerActive}
                        />
                      </View>
                      <View
                        className={cn(
                          c.littleArcActions,
                          compactWindow && c.littleArcActionsCompact
                        )}
                      >
                        <UnikitButton
                          variant="default"
                          size="sm"
                          // UniKit Pressable defaults to a single focus target;
                          // accessibilityLabel keeps icon+label announced together.
                          accessibilityLabel={tr("littleArc.promote")}
                          // hitSlop widens the touch target past the 32dp
                          // visual (issue #24 helper); vertically the
                          // h-toolbar row bounds the effective target, and on
                          // compactWindow horizontal slop stays inside gap-sm.
                          hitSlop={littleArcPromoteHitSlop(compactWindow)}
                          className={cn(
                            c.littleArcPromoteButton,
                            compactWindow && "min-w-0"
                          )}
                          onPress={promoteLittleArc}
                        >
                          <ChromeIcon name="pin" className="size-[14px] text-white" />
                          {!compactWindow && (
                            <Text className="text-white text-small font-bold">
                              {tr("littleArc.promote")}
                            </Text>
                          )}
                        </UnikitButton>
                        {linkPreview && linkPreview.preview === littleArcTabId && state?.tabs.some(tab => tab.id === linkPreview.source && !tab.suspended) && (
                          <IconButton
                            label={tr("content.split")}
                            icon="split"
                            onPress={() => {
                              const { source, preview } = linkPreview;
                              run(controller.activate(preview, [source, preview]).then(() => {
                                setLinkPreview(null);
                                setLittleArcTabId(null);
                                updateUi({ type: "setLittleArcActiveTab", id: null });
                                setSplitLayout(commitSplitDrop(null, preview, source, "right"));
                                setFocused(preview);
                              }));
                            }}
                          />
                        )}
                        <IconButton
                          label={tr("littleArc.close")}
                          icon="close"
                          onPress={closeLittleArc}
                        />
                      </View>
                    </Animated.View>
                  </Animated.View>
                )}
                <SidebarLayer
                  visible={
                    sidebarMotion.rail &&
                    !contentFullscreen &&
                    !isLittleArc &&
                    // Bottom phone chrome replaces this top row (issue #19);
                    // the rail column beside the content stays.
                    !bottomChrome && !ui.toolbarHidden
                  }
                  active={
                    ui.sidebarCollapsed && !contentFullscreen && !isLittleArc
                  }
                  className={cn(
                    contentFullscreen || isLittleArc || ui.toolbarHidden ? "hidden" : "flex",
                    "overflow-hidden"
                  )}
                  style={{
                    height: sideP.interpolate({
                      inputRange: [0, 1],
                      // Phone h-toolbar is 48; the tablet token (46) clips it.
                      outputRange: [toolbarLayerHeight(compactWindow), 0],
                    }),
                    opacity: sideP.interpolate({
                      inputRange: [0, 1],
                      outputRange: [1, 0],
                    }),
                  }}
                >
                  <View
                    className={cn(
                      c.canvasToolbar,
                      compactWindow && c.canvasToolbarCompact
                    )}
                    {...toolbarTabSwipe.panHandlers}
                  >
                    <AnimatedView
                      className={cn(
                        c.compactNavigation,
                        compactWindow && c.compactNavigationCompact
                      )}
                      style={{
                        transform: [{ translateX: toolbarTabSwipe.offsetX }],
                      }}
                    >
                      {toolbarControls(false)}
                    </AnimatedView>
                    <TabSwipePreviewBadge preview={toolbarTabSwipe.preview} />
                  </View>
                </SidebarLayer>
                <View
                  ref={panesRef}
                  collapsable={false}
                  accessible={false}
                  accessibilityLabel={tr("chrome.splitCanvas")}
                  className={cn(
                    c.panes,
                    renderSplit?.orientation === "vertical" && c.panesVertical
                  )}
                >
                  {hasWallpaper && !first && !second && !gridTabs.length && <PaperSurface wash />}
                  {[first, second, ...gridTabs].filter(Boolean).map((tab, index) => {
                    const item = tab!;
                    const hiddenByFullscreen =
                      contentFullscreen && item.id !== fullscreenTabId;
                    const ratio = contentFullscreen
                      ? 1
                      : renderSplit
                      ? fixedSplitGeometry
                        ? index === 0
                          ? renderSplit.ratio
                          : 1 - renderSplit.ratio
                        : index === 0
                        ? splitMotion.firstFraction
                        : splitMotion.firstFraction.interpolate({
                            inputRange: [0, 1],
                            outputRange: [1, 0],
                          })
                      : 1;
                    // Geometry and chrome share the transition so no pane jumps
                    // to its final bounds before its content appears.
                    const joiner =
                      !contentFullscreen &&
                      !fixedSplitGeometry &&
                      splitOpen &&
                      index === 1;
                    const leaving =
                      !contentFullscreen &&
                      !fixedSplitGeometry &&
                      !splitOpen &&
                      !!renderSplit &&
                      item.id !== target;
                    const vertical = renderSplit?.orientation === "vertical";
                    const contentMotion =
                      joiner || leaving
                        ? {
                            opacity: splitP,
                            transform: [
                              vertical
                                ? {
                                    translateY: splitP.interpolate({
                                      inputRange: [0, 1],
                                      outputRange: [index === 0 ? -16 : 16, 0],
                                    }),
                                  }
                                : {
                                    translateX: splitP.interpolate({
                                      inputRange: [0, 1],
                                      outputRange: [index === 0 ? -16 : 16, 0],
                                    }),
                                  },
                            ],
                          }
                        : null;
                    return (
                      <React.Fragment key={item.id}>
                        {index === 1 && !gridActive && renderSplit && (
                          <AnimatedView
                            className={cn(contentFullscreen && c.hidden)}
                            style={[
                              { opacity: fixedSplitGeometry ? 1 : splitP },
                              vertical
                                ? {
                                    height: fixedSplitGeometry
                                      ? 2
                                      : splitP.interpolate({
                                          inputRange: [0, 1],
                                          outputRange: [0, 2],
                                        }),
                                  }
                                : {
                                    width: fixedSplitGeometry
                                      ? 2
                                      : splitP.interpolate({
                                          inputRange: [0, 1],
                                          outputRange: [0, 2],
                                        }),
                                  },
                            ]}
                            pointerEvents={splitOpen ? "auto" : "none"}
                          >
                            <View
                              accessibilityRole="adjustable"
                              accessibilityLabel={tr("chrome.resizeSplit")}
                              accessibilityActions={[
                                {
                                  name: "increment",
                                  label: tr("chrome.growFirst"),
                                },
                                {
                                  name: "decrement",
                                  label: tr("chrome.shrinkFirst"),
                                },
                              ]}
                              onAccessibilityAction={(event) => {
                                const delta =
                                  event.nativeEvent.actionName === "increment"
                                    ? 0.05
                                    : -0.05;
                                if (validSplit)
                                  setSplitLayout({
                                    ...validSplit,
                                    ratio: clampSplitRatio(
                                      validSplit.ratio + delta
                                    ),
                                  });
                              }}
                              hitSlop={8}
                              className={cn(
                                c.divider,
                                !vertical && "h-full",
                                renderSplit.orientation === "vertical" &&
                                  c.dividerVertical
                              )}
                              {...dividerPanResponder.panHandlers}
                            >
                              <View
                                className={cn(
                                  c.dividerHandle,
                                  renderSplit.orientation === "vertical" &&
                                    c.dividerHandleVertical
                                )}
                              />
                            </View>
                          </AnimatedView>
                        )}
                        <AnimatedView
                          pointerEvents={
                            leaving || hiddenByFullscreen ? "none" : "auto"
                          }
                          importantForAccessibility={
                            leaving || hiddenByFullscreen
                              ? "no-hide-descendants"
                              : "auto"
                          }
                          className={paneClasses({
                            focused: !!renderSplit && target === item.id,
                            fullscreen: contentFullscreen,
                            hidden: hiddenByFullscreen,
                          })}
                          style={gridActive && renderSplit && !contentFullscreen ? gridPaneStyle(renderSplit, index) : [{ flex: ratio }]}
                        >
                          {renderSplit && (
                            <AnimatedView
                              className={"overflow-hidden"}
                              style={{
                                height: contentFullscreen
                                  ? 0
                                  : fixedSplitGeometry
                                  ? size.row
                                  : splitP.interpolate({
                                      inputRange: [0, 1],
                                      outputRange: [0, size.row],
                                    }),
                                opacity: fixedSplitGeometry ? 1 : splitP,
                              }}
                            >
                              <DragSource
                                reducedMotion={reducedMotion}
                                accessibilityLabel={tabLabel(item)}
                                className={cn(
                                  c.paneHeader,
                                  target === item.id && c.paneHeaderFocused
                                )}
                                onPress={() => setFocused(item.id)}
                                onDragStart={(x, y) =>
                                  beginDrag(item.id, tabLabel(item), x, y)
                                }
                                onDragMove={moveDrag}
                                onDragRelease={finishDrag}
                                onDragCancel={cancelDrag}
                              >
                                <Favicon
                                  url={item.url}
                                  fallback={tabLabel(item)
                                    .slice(0, 1)
                                    .toUpperCase()}
                                  size={16}
                                  radius={4}
                                />
                                <Text
                                  numberOfLines={1}
                                  className={c.paneHeaderTitle}
                                >
                                  {tabLabel(item)}
                                </Text>
                                <ChromeIcon
                                  className={cn(
                                    "size-[16px]",
                                    "text-ink-muted"
                                  )}
                                  name="more"
                                />
                              </DragSource>
                            </AnimatedView>
                          )}
                          <AnimatedView
                            className={c.paneContent}
                            style={contentMotion ? [contentMotion] : undefined}
                          >
                            <PaneLoadBar
                              tabId={item.id}
                              theme={theme}
                              reducedMotion={reducedMotion}
                            />
                            {renderSurface(item.id, item.url)}
                            <Overlay
                              open={
                                item.url === NEW_TAB_URL &&
                                !controller.isPopupTab(item.id)
                              }
                              className={c.newTabOverlay}
                              pop
                              reducedMotion={reducedMotion}
                            >
                              {item.url === NEW_TAB_URL &&
                                !controller.isPopupTab(item.id) && (
                                  <NewTabPage
                                    shortcuts={ui.newTabShortcuts}
                                    onSetShortcuts={(shortcuts) =>
                                      updateUi({
                                        type: "setNewTabShortcuts",
                                        shortcuts,
                                      })
                                    }
                                    keyboardInset={keyboardInset}
                                    visibleHeight={newTabVisibleHeight}
                                    reducedMotion={reducedMotion}
                                    engine={ui.searchEngine}
                                    remoteScope={!quickOpen && item.id === remoteScope ? remoteScope : undefined}
                                    siteSearches={ui.siteSearches}
                                    suggestions={suggestionSources}
                                    commands={registry.entries(language)}
                                    onCommand={(id) => registry.execute(id)}
                                    onOpenUrl={(url) =>
                                      loadInPane(item.id, url)
                                    }
                                    onOpenTab={(id) => {
                                      const blank = item.id;
                                      switchTab(id);
                                      if (blank !== id)
                                        run(controller.close(blank));
                                    }}
                                  />
                                )}
                            </Overlay>
                          </AnimatedView>
                        </AnimatedView>
                      </React.Fragment>
                    );
                  })}
                  {gridActive && validSplit && !contentFullscreen && !pipVisible && <GridDividers
                    key={JSON.stringify([validSplit.orientation, ...paneIds(validSplit)])}
                    layout={validSplit}
                    labels={validSplit.orientation === "horizontal" ? [tr("splitGroup.columnWidth"), tr("splitGroup.rowHeight")] : [tr("splitGroup.rowHeight"), tr("splitGroup.columnWidth")]}
                    onResize={(key, value) => setSplitLayout(current => current && current.first === validSplit.first && current.second === validSplit.second && current.gridTail === validSplit.gridTail && current.orientation === validSplit.orientation ? { ...current, [key]: value } : current)}
                  />}
                  {drag?.zone && (
                    <View
                      pointerEvents="none"
                      className={cn(
                        c.dropPreview,
                        drag.zone === "left" && c.dropLeft,
                        drag.zone === "right" && c.dropRight,
                        drag.zone === "top" && c.dropTop,
                        drag.zone === "bottom" && c.dropBottom
                      )}
                    />
                  )}
                </View>
                {ui.toolbarHidden && !contentFullscreen && !isLittleArc && (
                  <View
                    onPointerEnter={event => {
                      if (event.nativeEvent.pointerType === "mouse") setToolbarPeek(true);
                    }}
                    onPointerLeave={() => setToolbarPeek(false)}
                    className={cn("absolute right-0 flex-row items-center rounded-control bg-sunken", bottomChrome ? "bottom-0" : "top-0", toolbarPeekControls.includes("address") && "left-0")}
                  >
                    {toolbarPeekControls.map((id) => {
                      switch (id) {
                        case "back":
                          return <IconButton key={id} label={tr("chrome.back")} icon="back" disabled={!canGoBack} onPress={goBack} />;
                        case "address":
                          return <View key={id} className="flex-1"><AddressTrigger compact url={addressValue} security={target ? browser.security[target] : undefined} onPress={() => openLocationEditor("touch")} /></View>;
                      }
                    })}
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={tr("chrome.showToolbar")}
                      onPress={() => { setToolbarPeek(false); updateUi({ type: "showToolbar" }); }}
                      className="size-[48px] items-center justify-center"
                    >
                      <ChromeIcon name="window" className="size-[18px] text-ink" />
                    </Pressable>
                  </View>
                )}
                <Overlay
                  open={!!findTab}
                  className={c.findOverlay}
                  touchThrough
                  dim={false}
                  reducedMotion={reducedMotion}
                >
                  {findTab && (
                    <FindBar
                      key={findTab}
                      onFind={(text) => {
                        lastFindQuery.current = text;
                        if (typeof platform.findInPage === "function")
                          platform.findInPage(findTab, text, false);
                      }}
                      onStep={(backward) => {
                        if (typeof platform.findInPage === "function")
                          platform.findInPage(
                            findTab,
                            lastFindQuery.current,
                            backward
                          );
                      }}
                      onClose={closeFind}
                      result={findResult}
                    />
                  )}
                </Overlay>
              </AnimatedView>
            </View>
            {/* adjustNothing keeps the Gecko surface stable under the IME;
                the docked phone bar instead rides the owner-confirmed inset
                so it never sits behind the soft keyboard (issue #25). The
                translate keeps the column layout — and the tablet's top
                chrome, which never reaches this branch — untouched. */}
            {dockedBarVisible && (
              <View
                collapsable={false}
                style={imeLiftStyle(keyboardInset)}
              >
                {bottomChrome ? (
                  <PhoneBottomBar
                    onOpenSpaces={() => setSpaceSwitcher(true)}
                    tabSwipe={toolbarTabSwipe}
                  >
                    {toolbarControls(false)}
                  </PhoneBottomBar>
                ) : (
                  <PhoneHybridBar
                    tabs={hybridBarTabs}
                    onSelectTab={revealTab}
                    onLongPressTab={openTabMenu}
                    onNewTab={() => openQuickOpen("touch")}
                    onOpenSettings={() => setSettings(true)}
                    onOpenSpaces={() => setSpaceSwitcher(true)}
                  />
                )}
              </View>
              )}
            </View>
            <Overlay
              open={notice !== ""}
              className={c.noticeBanner}
              lift={-12}
              touchThrough
              reducedMotion={reducedMotion}
            >
              <View pointerEvents="none">
                <Text className={c.noticeText}>{notice}</Text>
              </View>
            </Overlay>
            <OverlaySheet
              open={!!menuTab}
              onClose={() => setCtxMenuTabId(null)}
              bottomInset={keyboardInset}
              reducedMotion={reducedMotion}
            >
              {menuTab && state && (
                <TabContextMenuDialog
                  tab={
                    menuTab
                      ? {
                          id: menuTab.id,
                          title: tabLabel(menuTab),
                          workspaceId: menuTab.favorite
                            ? state.activeWorkspaceId
                            : menuTab.workspaceId,
                          favorite: !!menuTab.favorite,
                          pinned: !!menuTab.pinned,
                        }
                      : null
                  }
                  anchor={ctxMenuAnchor}
                  workspaces={state.workspaces}
                  onCloseTab={() => closeTab(menuTab.id)}
                  onRename={
                    menuTab
                      ? () => {
                          setCtxMenuTabId(null);
                          setRenameTab({
                            id: menuTab.id,
                            value: menuTab.customTitle || menuTab.title,
                          });
                        }
                      : undefined
                  }
                  onEnterSelection={
                    menuTab
                      ? () => {
                          setCtxMenuTabId(null);
                          setSelectionMode(true);
                          setSelectedTabIds(new Set([menuTab.id]));
                        }
                      : undefined
                  }
                  onSplit={() => {
                    exitSelectionMode();
                    setSplitPickerTabId(menuTab.id);
                  }}
                  onCopyLink={() => {
                    platform.copyToClipboard(menuTab.url);
                    flashNotice(tr("chrome.linkCopied"));
                  }}
                  onReset={
                    menuTab.favorite || menuTab.pinned
                      ? () => run(controller.reset(menuTab.id))
                      : undefined
                  }
                  onToggleFavorite={
                    menuTab.private
                      ? undefined
                      : () => {
                          if (!menuTab) return;
                          run(
                            controller.setFavorite(
                              menuTab.id,
                              !menuTab.favorite
                            )
                          );
                        }
                  }
                  onTogglePin={
                    menuTab.private
                      ? undefined
                      : () => {
                          if (!menuTab) return;
                          run(
                            controller.setPinned(menuTab.id, !menuTab.pinned)
                          );
                        }
                  }
                  onDuplicate={() => {
                    if (!menuTab) return;
                    const workspaceId = menuTab.favorite
                      ? state.activeWorkspaceId
                      : menuTab.workspaceId;
                    // Duplicating a private tab keeps the browsing mode.
                    if (menuTab.private) {
                      run(
                        controller
                          .createTab(menuTab.url, workspaceId, {
                            private: true,
                          })
                          .then((snapshot) => {
                            setSplitLayout(null);
                            setFocused(snapshot.activeTabId ?? null);
                          })
                      );
                    } else createTabAndShow(menuTab.url, workspaceId);
                  }}
                  onOpenInNewWindow={
                    // The focused pane can pop out only when another live tab can
                    // take its place, so the main browser never shows a stolen pane.
                    menuTab &&
                    !menuTab.suspended &&
                    (!fullscreenPaneIds.includes(menuTab.id) ||
                      activatableTabs(
                        openTabs,
                        menuTab.favorite
                          ? state.activeWorkspaceId
                          : menuTab.workspaceId
                      ).some((t) => t.id !== menuTab.id && !!t.private === !!menuTab.private && !windowedTabs.includes(t.id)))
                      ? () => {
                          if (!menuTab) return;
                          setCtxMenuTabId(null);
                          if (!fullscreenPaneIds.includes(menuTab.id)) {
                            void platform
                              .openInNewWindow?.(menuTab.id)
                              .catch(() => {});
                            return;
                          }
                          void platform.openInNewWindow?.(menuTab.id)
                            .then(() => controller.replaceWindowTab(menuTab.id, state.activeTabId))
                            .then(snapshot => {
                              const split = validSplitRef.current;
                              if (!snapshot && (!split || !paneIds(split).includes(menuTab.id))) return;
                              setSplitLayout(null);
                              setFocused(controller.snapshot?.activeTabId ?? null);
                            })
                            .catch(error => setError(String(error)));
                        }
                      : undefined
                  }
                  folders={folderDestinations(spaceFolders).map(({ id, path }) => ({ id, title: path }))}
                  onMoveToFolder={menuTab.private || menuTab.panel ? undefined :
                    (folderId) => pinToFolder(menuTab.id, folderId)}
                  onMoveToWorkspace={(workspaceId) => moveTabToSpace(menuTab.id, workspaceId)}
                  onCloseOthers={() => {
                    if (!menuTab) return;
                    openTabs
                      .filter(
                        (t) =>
                          t.workspaceId ===
                            (menuTab.favorite
                              ? state.activeWorkspaceId
                              : menuTab.workspaceId) &&
                          t.id !== menuTab.id &&
                          !t.favorite &&
                          !t.pinned &&
                          // Panels are restored surfaces, not bulk-cleanup
                          // targets — same rule as clearUnpinnedTargets.
                          !t.panel
                      )
                      .forEach((t) => closeTab(t.id));
                  }}
                  onClose={() => setCtxMenuTabId(null)}
                />
              )}
            </OverlaySheet>
            <OverlaySheet
              open={!!sidebarMenu}
              onClose={() => setSidebarMenu(null)}
              bottomInset={keyboardInset}
              reducedMotion={reducedMotion}
            >
              {sidebarMenu &&
                (sidebarMenu.kind === "split" && sidebar.split ? (
                  <SidebarPageMenu
                    title={tr(
                      sidebar.split.pages[0].private
                        ? "chrome.privateSplit"
                        : "chrome.splitView"
                    )}
                    anchor={sidebarMenu.anchor}
                    onClose={() => setSidebarMenu(null)}
                    pages={sidebar.split.pages.map((page, index) => ({
                      ...page,
                      detail: sidebar.split!.pages.length > 2 ? page.url : tr(
                        sidebar.split!.orientation === "horizontal"
                          ? index
                            ? "side.right"
                            : "side.left"
                          : index
                          ? "side.bottom"
                          : "side.top"
                      ),
                      selected: page.id === sidebar.split!.focusedId,
                      onPress: () => switchTab(page.id),
                      onMenu: (anchor) =>
                        openTabMenu(page.id, anchor.x, anchor.y),
                    }))}
                    actions={[
                      {
                        id: "orientation",
                        label: tr(
                          sidebar.split.orientation === "horizontal"
                            ? "chrome.arrangeVertical"
                            : "chrome.arrangeHorizontal"
                        ),
                        icon: "split",
                        onPress: () =>
                          setSplitLayout((current) =>
                            current &&
                            current.first === sidebar.split?.pages[0].id &&
                            current.second === sidebar.split?.pages[1].id
                              ? {
                                  ...current,
                                  orientation:
                                    current.orientation === "horizontal"
                                      ? "vertical"
                                      : "horizontal",
                                }
                              : current
                          ),
                      },
                      {
                        id: "unsplit",
                        label: tr("chrome.unsplit"),
                        icon: "sidebar",
                        onPress: toggleSplit,
                      },
                    ]}
                  />
                ) : sidebarMenu.kind === "folderPages" && sidebarMenu.id ? (
                  <SidebarPageMenu
                    title={
                      findSidebarFolder(sidebar.folders, sidebarMenu.id)?.folder
                        .title ?? tr("chrome.folder")
                    }
                    anchor={sidebarMenu.anchor}
                    onClose={() => setSidebarMenu(null)}
                    pages={(
                      findSidebarFolder(sidebar.folders, sidebarMenu.id)
                        ?.bookmarks ?? []
                    ).map((bookmark) => {
                      const tab = bookmarkTabs.get(bookmark.id);
                      return {
                        id: bookmark.id,
                        title: bookmark.title,
                        url: tab?.url || bookmark.url,
                        private: !!tab?.private,
                        selected: !!tab && !tab.suspended && tab.id === target,
                        onPress: () =>
                          tab ? switchTab(tab.id) : openBookmark(bookmark),
                        onMenu: (anchor) =>
                          setSidebarMenu({
                            kind: "bookmark",
                            id: bookmark.id,
                            anchor,
                          }),
                      };
                    })}
                    actions={[
                      {
                        id: "manage",
                        label: tr("chrome.folderActions"),
                        icon: "folder",
                        onPress: () =>
                          setSidebarMenu({
                            kind: "folder",
                            id: sidebarMenu.id,
                            anchor: sidebarMenu.anchor,
                          }),
                      },
                    ]}
                  />
                ) : (
                  <ActionMenu
                    title={
                      sidebarMenu.kind === "create"
                        ? tr("chrome.addSidebar")
                        : sidebarMenu.kind === "folder"
                        ? tr("chrome.folder")
                        : sidebarMenu.kind === "bookmarkMove"
                        ? tr("chrome.moveBookmark")
                        : tr("chrome.bookmark")
                    }
                    anchor={sidebarMenu.anchor}
                    items={sidebarActions()}
                    onClose={() => setSidebarMenu(null)}
                  />
                ))}
            </OverlaySheet>
            {selectionMoveMenu && (
              <ActionMenu
                title={tr("chrome.selectionMoveTitle")}
                items={(state?.workspaces ?? []).map((workspace) => ({
                  id: workspace.id,
                  label: workspace.name,
                  icon: "space",
                  onPress: () => moveSelectedTabs(workspace.id),
                }))}
                onClose={() => setSelectionMoveMenu(false)}
              />
            )}
            <OverlaySheet
              open={!!splitPickerTabId}
              onClose={() => setSplitPickerTabId(null)}
              bottomInset={keyboardInset}
              reducedMotion={reducedMotion}
            >
              {splitPickerTabId && (
                <ActionMenu
                  title={tr("chrome.chooseSplitTab")}
                  onClose={() => setSplitPickerTabId(null)}
                  items={activatableTabs(openTabs, state?.activeWorkspaceId)
                    .filter(
                      (tab) =>
                        tab.id !== splitPickerTabId &&
                        // Splits never cross the browsing-mode boundary.
                        !!tab.private ===
                          !!state?.tabs.find(
                            (origin) => origin.id === splitPickerTabId
                          )?.private
                    )
                    .map((tab) => ({
                      id: tab.id,
                      label: tabLabel(tab),
                      icon: "split",
                      onPress: () => {
                        const origin = splitPickerTabId;
                        if (!origin) return;
                        run(
                          controller
                            .activate(origin, [origin, tab.id])
                            .then(() => {
                              setSplitLayout({
                                first: origin,
                                second: tab.id,
                                orientation: "horizontal",
                                ratio: 0.5,
                              });
                              setFocused(origin);
                            })
                        );
                      },
                    }))}
                />
              )}
            </OverlaySheet>
            <OverlaySheet
              open={newFolderOpen}
              onClose={closeNewFolder}
              bottomInset={keyboardInset}
              reducedMotion={reducedMotion}
            >
              {newFolderOpen && (
                <DialogCard variant="compact">
                  <DialogHeader
                    title={
                      <Text className={cn(c.dialogTitle, "flex-1")}>
                        {newFolderParent ? tr("chrome.newSubfolder", {
                          name: spaceFolders.find((item) => item.id === newFolderParent)?.title ?? tr("chrome.folder"),
                        }) : tr("chrome.newFolder")}
                      </Text>
                    }
                    closeLabel={tr("common.cancel")}
                    onClose={closeNewFolder}
                  />
                  <TextInput
                    accessibilityLabel={tr("chrome.folderName")}
                    autoFocus
                    value={folderName}
                    onChangeText={setFolderName}
                    className={c.commandInput}
                    placeholder={tr("chrome.folderName")}
                    placeholderTextColorClassName="accent-ink-faint"
                  />
                  <View className="flex-row gap-md">
                    <Button
                      label={tr("common.cancel")}
                      className="flex-1"
                      onPress={closeNewFolder}
                    />
                    <Button
                      label={tr("chrome.createFolder")}
                      variant="default"
                      className="flex-1"
                      disabled={!folderName.trim()}
                      onPress={() => {
                        if (!folderName.trim()) return;
                        run(
                          controller
                            .bookmarkFolderCreate(folderName.trim(), newFolderParent)
                            .then(snapshot => {
                              if (newFolderParent) setExpandedFolders(current => expandFolderPath(current, snapshot.bookmarkFolders ?? [], newFolderParent));
                              closeNewFolder();
                              setFolderName("");
                            })
                        );
                      }}
                    />
                  </View>
                </DialogCard>
              )}
            </OverlaySheet>
            <OverlaySheet
              open={splitGroupDialog === "save"}
              onClose={() => setSplitGroupDialog(null)}
              bottomInset={keyboardInset}
              reducedMotion={reducedMotion}
            >
              {splitGroupDialog === "save" && (
                <DialogCard variant="compact">
                  <DialogHeader
                    title={
                      <Text className={cn(c.dialogTitle, "flex-1")}>
                        {tr(
                          pendingSplitSave.current?.splitGroupId
                            ? "splitGroup.renameTitle"
                            : "splitGroup.saveTitle"
                        )}
                      </Text>
                    }
                    closeLabel={tr("common.cancel")}
                    onClose={() => setSplitGroupDialog(null)}
                  />
                  <Text className={c.dialogHelp}>
                    {tr("splitGroup.nameLabel")}
                  </Text>
                  <TextInput
                    accessibilityLabel={tr("splitGroup.nameLabel")}
                    className={c.commandInput}
                    value={splitGroupName}
                    onChangeText={setSplitGroupName}
                    autoFocus
                  />
                  <View className="flex-row gap-md">
                    <Button
                      label={tr("common.cancel")}
                      className="flex-1"
                      onPress={() => setSplitGroupDialog(null)}
                    />
                    <Button
                      label={tr("splitGroup.save")}
                      variant="default"
                      className="flex-1"
                      disabled={!splitGroupName.trim()}
                      onPress={confirmSplitGroupSave}
                    />
                  </View>
                </DialogCard>
              )}
            </OverlaySheet>
            <OverlaySheet
              open={!!renameTab}
              onClose={() => setRenameTab(null)}
              bottomInset={keyboardInset}
              reducedMotion={reducedMotion}
            >
              {renameTab && (
                <DialogCard variant="compact">
                  <DialogHeader
                    title={
                      <Text className={cn(c.dialogTitle, "flex-1")}>
                        {tr("chrome.renameTab")}
                      </Text>
                    }
                    closeLabel={tr("common.cancel")}
                    onClose={() => setRenameTab(null)}
                  />
                  <TextInput
                    accessibilityLabel={tr("chrome.renameTab")}
                    className={c.commandInput}
                    value={renameTab.value}
                    onChangeText={(value) =>
                      setRenameTab((current) =>
                        current ? { ...current, value } : current
                      )
                    }
                    autoFocus
                  />
                  <View className="flex-row gap-md">
                    <Button
                      label={tr("common.cancel")}
                      className="flex-1"
                      onPress={() => setRenameTab(null)}
                    />
                    <Button
                      label={tr("common.save")}
                      variant="default"
                      className="flex-1"
                      disabled={!renameTab.value.trim()}
                      onPress={confirmTabRename}
                    />
                  </View>
                </DialogCard>
              )}
            </OverlaySheet>
            <OverlaySheet
              open={splitGroupDialog === "manage"}
              onClose={() => setSplitGroupDialog(null)}
              bottomInset={keyboardInset}
              reducedMotion={reducedMotion}
            >
              {splitGroupDialog === "manage" &&
                state && (
                  <DialogCard variant="compact">
                    <DialogHeader
                      title={
                        <Text className={cn(c.dialogTitle, "flex-1")}>
                          {tr("splitGroup.manageTitle")}
                        </Text>
                      }
                      closeLabel={tr("common.cancel")}
                      onClose={() => setSplitGroupDialog(null)}
                    />
                    {(state.splitGroups ?? [])
                      .filter(
                        (group) =>
                          group.workspaceId === state.activeWorkspaceId
                      )
                      .map((group) => (
                        <View
                          key={group.id}
                          className="flex-row items-center gap-sm px-lg py-xs rounded-field bg-sunken border border-hairline"
                        >
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={tr("splitGroup.restore", {
                              name: group.name,
                              count: 2 + (group.extraPanes?.length ?? 0),
                            })}
                            className="flex-1 flex-row items-center gap-lg py-sm active:opacity-pressed"
                            onPress={() => openSplitGroup(group)}
                          >
                            <ChromeIcon name="split" size={16} className="text-ink-muted" />
                            <Text numberOfLines={1} className={cn(c.optionTitle, "flex-1")}>
                              {group.name}
                            </Text>
                            <Text className="text-small text-ink-muted">
                              {tr("splitGroup.panes", { count: 2 + (group.extraPanes?.length ?? 0) })}
                            </Text>
                          </Pressable>
                          <IconButton
                            label={tr("splitGroup.rename", {
                              name: group.name,
                            })}
                            icon="edit"
                            onPress={() => openSplitGroupRename(group)}
                          />
                          <IconButton
                            label={tr("splitGroup.remove", {
                              name: group.name,
                            })}
                            icon="close"
                            onPress={() => run(controller.splitGroupRemove(group.id))}
                          />
                        </View>
                      ))}
                    {(state.splitGroups ?? []).filter(
                      (group) => group.workspaceId === state.activeWorkspaceId
                    ).length === 0 && (
                      <Text className={c.dialogHelp}>
                        {tr("splitGroup.empty")}
                      </Text>
                    )}
                  </DialogCard>
                )}
            </OverlaySheet>
            {/* One open state, two presentations (issue #19): phone bottom
                and hybrid modes dock the Space picker at the bottom edge;
                top/tablet layouts keep the centered dialog. */}
            <OverlaySheet
              open={!!spaceSwitcher}
              onClose={closeSpaces}
              position={spaceBottomSheet ? "bottom" : "center"}
              contentClassName={
                spaceBottomSheet ? undefined : draft ? "items-end justify-center px-xxl" : "justify-start items-start pt-[186px] pl-[12px]"
              }
              bottomInset={keyboardInset}
              reducedMotion={reducedMotion}
            >
              {draft && activeWorkspace ? (
                <SpaceColorPicker name={activeWorkspace.name} value={draft} sheet={spaceBottomSheet}
                  followsSpace={!ui.colorSource || ui.colorSource === 'space'}
                  onClose={closeSpaces} onChange={(value) => setSpaceEdit(current => current?.id === activeWorkspace.id ? { ...current, value } : current)}
                  onApply={() => {
                    updateUi({ type: 'setSpacePalette', id: activeWorkspace.id, palette: activeStyle ?? null });
                    closeSpaces();
                  }} />
              ) : spaceSwitcherProps && (spaceBottomSheet ? (
                  <SpaceSheet {...spaceSwitcherProps} />
                ) : (
                  <SpaceSwitcherDialog {...spaceSwitcherProps} />
                ))}
            </OverlaySheet>
            <OverlaySheet
              open={tabSwitcher}
              position={compactWindow ? "bottom" : "center"}
              onClose={() => setTabSwitcher(false)}
              bottomInset={keyboardInset}
              reducedMotion={reducedMotion}
            >
              <DialogCard variant={compactWindow ? "sheet" : "dialog"}
                className={windowHeight < 360 ? "max-h-[98%] py-xs gap-xs" : "max-h-[82%]"}>
                <TabOverview
                  key={`${tabSwitcher}:${activePrivate}`}
                  onClose={() => setTabSwitcher(false)}
                  tabs={openTabs}
                  archived={ui.tabArchiveDays ? archived : undefined}
                  view={ui.tabView}
                  onView={view => updateUi({ type: "setTabView", view })}
                  workspaces={state?.workspaces ?? []}
                  privateMode={activePrivate}
                  activeId={target}
                  label={tabLabel}
                  onSelect={(id) => { setTabSwitcher(false); revealTab(id); }}
                  onCloseTab={(id) => { setTabSwitcher(false); closeTab(id); }}
                />
              </DialogCard>
            </OverlaySheet>
            <OverlaySheet
              open={!!historyOpen}
              onClose={() =>
                closeSettingsChild("history", () => setHistoryOpen(false))
              }
              bottomInset={keyboardInset}
              reducedMotion={reducedMotion}
            >
              <HistoryDialog
                entries={history.entries}
                syncedVisits={selectSyncedHistoryDialogRows(syncState.history)}
                onOpen={(url) => {
                  settingsReturn.current = null;
                  createTabInActiveMode(url);
                }}
                onClear={() => {
                  void history.clear().then((ok) => {
                    if (!ok) setError(tr("chrome.historyClearFailed"));
                  });
                }}
                onClose={() =>
                  closeSettingsChild("history", () => setHistoryOpen(false))
                }
              />
            </OverlaySheet>
            {drag && (
              <AnimatedView
                pointerEvents="none"
                className={c.dragGhost}
                style={[
                  {
                    opacity: ghostOpacity,
                    transform: [
                      { translateX: ghostPosition.x },
                      { translateY: ghostPosition.y },
                      { scale: ghostScale },
                    ],
                  },
                ]}
              >
                <Text numberOfLines={1} className={c.dragGhostText}>
                  {drag.destination ?? drag.title}
                </Text>
              </AnimatedView>
            )}
            <OverlaySheet
              open={!!quickOpen}
              onClose={closeQuickOpen}
              bottomInset={keyboardInset}
              reducedMotion={reducedMotion}
            >
              {quickOpen && (
                <DialogCard variant="appDialog" className={c.quickOpenDialog}>
                  <AddressBox
                    key={quickOpenPresentation}
                    ref={quickOpenInputRef}
                    autoFocus
                    softInput={quickOpenSoft}
                    reducedMotion={reducedMotion}
                    engine={ui.searchEngine}
                    remoteScope={remoteScope}
                    siteSearches={ui.siteSearches}
                    value={
                      quickOpenEdit && targetUrl !== NEW_TAB_URL
                        ? targetUrl
                        : undefined
                    }
                    suggestions={suggestionSources}
                    commands={quickOpenEdit ? [] : registry.entries(language)}
                    onDismiss={closeQuickOpen}
                    onOpenTab={
                      quickOpenEdit
                        ? undefined
                        : (id) => {
                            closeQuickOpen();
                            switchTab(id);
                          }
                    }
                    onCommand={(id) => {
                      closeQuickOpen();
                      registry.execute(id);
                    }}
                    onSubmit={(url) => {
                      closeQuickOpen();
                      if (quickOpenEdit) {
                        if (target) loadInPane(target, url);
                      } else {
                        createTabInActiveMode(url);
                      }
                    }}
                  />
                  {favoriteTabs.length > 0 ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerClassName={c.quickOpenRow}
                    >
                      {favoriteTabs.map((tab) => (
                        <Pressable
                          key={tab.id}
                          accessibilityRole="button"
                          accessibilityLabel={tr("chrome.favoriteLabel", {
                            name: tab.customTitle || tab.title || tab.url,
                          })}
                          className={cn(
                            c.quickOpenTile,
                            "active:opacity-pressed"
                          )}
                          onPress={() => {
                            closeQuickOpen();
                            switchTab(tab.id);
                          }}
                        >
                          <View className={c.quickOpenTileIcon}>
                            <Favicon
                              url={tab.url}
                              fallback={(tab.customTitle || tab.title || tab.url)
                                .slice(0, 1)
                                .toUpperCase()}
                              size={22}
                              radius={6}
                            />
                          </View>
                          <Text
                            numberOfLines={1}
                            maxFontSizeMultiplier={1.35}
                            className={c.quickOpenTileLabel}
                          >
                            {tab.customTitle || tab.title || tab.url}
                          </Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                  ) : (
                    <Text className={c.quickOpenHint}>
                      {tr("chrome.quickOpenLinkHint")}
                    </Text>
                  )}
                  <SidebarSyncedTabsRegion
                    devices={quickOpenSyncedDevices}
                    onOpenUrl={(url) => {
                      closeQuickOpen();
                      createTabInActiveMode(url);
                    }}
                  />
                </DialogCard>
              )}
            </OverlaySheet>
            <OverlaySheet
              open={!!permissionRequest}
              onClose={() => decidePermission("dismiss")}
              bottomInset={keyboardInset}
              reducedMotion={reducedMotion}
            >
              {permissionRequest && (
                <PermissionDialog
                  request={{
                    origin: permissionRequest.origin,
                    kinds: permissionKindsFromEvent(permissionRequest.kind),
                    ephemeral: permissionRequest.ephemeral,
                  }}
                  onDecide={decidePermission}
                  onDismiss={() => decidePermission("dismiss")}
                />
              )}
            </OverlaySheet>
            <OverlaySheet
              open={!!palette}
              onClose={() => setPalette(false)}
              bottomInset={keyboardInset}
              reducedMotion={reducedMotion}
            >
              {palette && (
                <DialogCard variant="appDialog">
                  <Text className={c.dialogTitle}>{tr("chrome.commands")}</Text>
                  <TextInput
                    accessibilityLabel={tr("chrome.findCommand")}
                    value={query}
                    onChangeText={setQuery}
                    className={c.commandInput}
                    disableFullscreenUI
                  />
                  <ScrollView contentContainerClassName="gap-sm pb-lg">
                    {registry
                      .entries(language)
                      .filter((command) => {
                        const haystack = `${command.title} ${
                          command.keywords ?? ""
                        }`;
                        return haystack
                          .toLowerCase()
                          .includes(query.toLowerCase());
                      })
                      .map(({ id, title }) => (
                        <Button
                          key={id}
                          label={title}
                          className="min-h-[48px]"
                          onPress={() => {
                            setPalette(false);
                            registry.execute(id);
                          }}
                        />
                      ))}
                  </ScrollView>
                  <Button
                    label={tr("chrome.closeCommands")}
                    onPress={() => setPalette(false)}
                  />
                </DialogCard>
              )}
            </OverlaySheet>
            <OverlaySheet
              open={!!bookmarkManager}
              onClose={() =>
                closeSettingsChild("bookmarks", () =>
                  setBookmarkManager(false)
                )
              }
              bottomInset={keyboardInset}
              reducedMotion={reducedMotion}
            >
              {bookmarkManager && (
                <DialogCard variant="appDialog" className={c.bookmarkDialog}>
                  <DialogHeader
                    className="items-start"
                    title={
                      <Text className={cn(c.dialogTitle, "flex-1")}>
                        {tr("chrome.bookmarks")}
                      </Text>
                    }
                    closeLabel={tr("chrome.closeBookmarks")}
                    onClose={() =>
                      closeSettingsChild("bookmarks", () =>
                        setBookmarkManager(false)
                      )
                    }
                  />
                  <Text className={c.dialogHelp}>
                    {bookmarkFolder
                      ? tr("chrome.bookmarkInside", {
                          folder:
                            spaceFolders.find(
                              (folder) => folder.id === bookmarkFolder
                            )?.title ?? tr("chrome.folderFallback"),
                        })
                      : tr("chrome.bookmarkSavedIn", {
                          space:
                            activeWorkspace?.name ?? tr("chrome.thisSpace"),
                        })}
                  </Text>
                  <Text className={c.dialogHelp}>
                    {tr("chrome.bookmarkPrivateNote")}
                  </Text>
                  <View className={c.bookmarkForm}>
                    <TextInput
                      accessibilityLabel={tr("chrome.bookmarkTitle")}
                      value={bookmarkTitle}
                      onChangeText={setBookmarkTitle}
                      placeholder={tr("chrome.bookmarkName")}
                      placeholderTextColorClassName="accent-ink-faint"
                      className={c.commandInput}
                      autoCorrect={false}
                      disableFullscreenUI
                    />
                    <TextInput
                      accessibilityLabel={tr("chrome.bookmarkUrl")}
                      value={bookmarkUrl}
                      onChangeText={setBookmarkUrl}
                      placeholder="https://"
                      placeholderTextColorClassName="accent-ink-faint"
                      className={c.commandInput}
                      autoCapitalize="none"
                      autoCorrect={false}
                      disableFullscreenUI
                      keyboardType="url"
                    />
                    <View className={c.bookmarkActions}>
                      <Button
                        label={tr(
                          bookmarkEditing
                            ? "chrome.saveBookmark"
                            : "chrome.addBookmark"
                        )}
                        onPress={() => {
                          if (!bookmarkTitle.trim() || !bookmarkUrl.trim())
                            return;
                          run(
                            (bookmarkEditing
                              ? controller.bookmarkUpdate(
                                  bookmarkEditing,
                                  bookmarkTitle.trim(),
                                  bookmarkUrl.trim()
                                )
                              : controller.bookmarkCreate(
                                  bookmarkTitle.trim(),
                                  bookmarkUrl.trim(),
                                  bookmarkFolder
                                )
                            ).then(() => {
                              setBookmarkEditing(null);
                              setBookmarkTitle("");
                              setBookmarkUrl("");
                            })
                          );
                        }}
                      />
                      <Button
                        label={tr("chrome.addPage")}
                        onPress={() => {
                          const current = state?.tabs.find(
                            (tab) => tab.id === target
                          );
                          if (!current) return;
                          run(
                            controller.bookmarkCreate(
                              current.title || current.url,
                              current.url,
                              bookmarkFolder
                            )
                          );
                        }}
                      />
                    </View>
                  </View>
                  {!renamingFolder && (
                    <View className={c.bookmarkActions}>
                      <TextInput
                        accessibilityLabel={tr("chrome.newFolderName")}
                        value={folderName}
                        onChangeText={setFolderName}
                        placeholder={tr("chrome.newFolderName")}
                        placeholderTextColorClassName="accent-ink-faint"
                        className={cn(c.commandInput, "flex-1")}
                        autoCorrect={false}
                        autoCapitalize="none"
                        disableFullscreenUI
                      />
                      <Button
                        label={tr("chrome.addFolder")}
                        onPress={() => {
                          const name = folderName.trim();
                          if (!name) return;
                          run(
                            controller
                              .bookmarkFolderCreate(name, bookmarkFolder)
                              .then(() => {
                                Keyboard.dismiss();
                                setFolderName("");
                              })
                          );
                        }}
                      />
                    </View>
                  )}
                  <ScrollView className={c.bookmarkList}>
                    {spaceFolders
                      .filter((folder) => (folder.parentFolderId ?? "") === bookmarkFolder)
                      .map((folder) => (
                        <View key={folder.id} className={c.bookmarkRow}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={tr("chrome.openFolder", {
                              name: folder.title,
                            })}
                            className={c.folderRow}
                            onPress={() => setBookmarkFolder(folder.id)}
                          >
                            <ChromeIcon
                              className={cn("size-[18px]")}
                              name="folder"
                            />
                            <Text numberOfLines={1} className={c.optionTitle}>
                              {folder.title}
                            </Text>
                            <Text className={c.workspaceCount}>
                              {
                                spaceBookmarks.filter(
                                  (bookmark) =>
                                    (bookmark.folderId ?? "") === folder.id
                                ).length
                              }
                            </Text>
                          </Pressable>
                          <IconButton
                            label={tr("chrome.renameFolderNamed", {
                              name: folder.title,
                            })}
                            icon="edit"
                            onPress={() => {
                              setRenamingFolder(folder.id);
                              setFolderName(folder.title);
                            }}
                          />
                          <IconButton
                            label={tr("chrome.deleteFolderNamed", {
                              name: folder.title,
                            })}
                            icon="close"
                            onPress={() =>
                              run(controller.bookmarkFolderRemove(folder.id))
                            }
                          />
                        </View>
                      ))}
                    {renamingFolder && (
                      <View className={c.bookmarkActions}>
                        <TextInput
                          accessibilityLabel={tr("chrome.renameFolder")}
                          value={folderName}
                          onChangeText={setFolderName}
                          placeholder={tr("chrome.folderName")}
                          placeholderTextColorClassName="accent-ink-faint"
                          className={cn(c.commandInput, "flex-1")}
                          autoCorrect={false}
                          autoCapitalize="none"
                          disableFullscreenUI
                        />
                        <Button
                          label={tr("chrome.saveName")}
                          onPress={() => {
                            const name = folderName.trim();
                            if (!name || !renamingFolder) return;
                            run(
                              controller
                                .bookmarkFolderRename(renamingFolder, name)
                                .then(() => {
                                  setRenamingFolder(null);
                                  setFolderName("");
                                })
                            );
                          }}
                        />
                      </View>
                    )}
                    {bookmarkFolder && (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={tr("chrome.backBookmarks")}
                        className={c.bookmarkRow}
                        onPress={() => setBookmarkFolder(
                          spaceFolders.find((item) => item.id === bookmarkFolder)?.parentFolderId ?? ""
                        )}
                      >
                        <ChromeIcon className={cn("size-[18px]")} name="back" />
                        <Text className={c.optionTitle}>
                          {spaceFolders.find(
                            (folder) => folder.id === bookmarkFolder
                          )?.title ?? tr("chrome.folder")}
                        </Text>
                      </Pressable>
                    )}
                    {spaceBookmarks
                      .filter(
                        (bookmark) =>
                          (bookmark.folderId ?? "") === bookmarkFolder
                      )
                      .map((bookmark, index, list) => {
                        const all = state?.bookmarks ?? [];
                        const folders = spaceFolders;
                        const globalIndex = all.findIndex(
                          (item) => item.id === bookmark.id
                        );
                        // Up/down swap with the VISIBLE neighbor (same folder), so
                        // reordering reads honestly instead of jumping global slots.
                        const globalIndexOf = (row: { id: string }) =>
                          all.findIndex((item) => item.id === row.id);
                        const upTarget =
                          index > 0 ? globalIndexOf(list[index - 1]) : -1;
                        const downTarget =
                          index < list.length - 1
                            ? globalIndexOf(list[index + 1])
                            : -1;
                        return (
                          <View key={bookmark.id} className={c.bookmarkRow}>
                            <View className={c.bookmarkCopy}>
                              <Text numberOfLines={1} className={c.optionTitle}>
                                {bookmark.title}
                              </Text>
                              <Text
                                numberOfLines={1}
                                className={c.optionDescription}
                              >
                                {bookmark.url}
                              </Text>
                            </View>
                            {folders.length > 0 && (
                              <IconButton
                                label={tr("chrome.moveBookmarkNamed", {
                                  name: bookmark.title,
                                })}
                                icon="folder"
                                onPress={() => {
                                  setBookmarkManager(false);
                                  setSidebarMenu({
                                    kind: "bookmarkMove",
                                    id: bookmark.id,
                                  });
                                }}
                              />
                            )}
                            <IconButton
                              label={tr("chrome.moveBookmarkUp", {
                                name: bookmark.title,
                              })}
                              icon="chevronUp"
                              disabled={index === 0 || upTarget < 0}
                              onPress={() =>
                                run(
                                  controller.bookmarkMove(bookmark.id, upTarget)
                                )
                              }
                            />
                            <IconButton
                              label={tr("chrome.moveBookmarkDown", {
                                name: bookmark.title,
                              })}
                              icon="chevronDown"
                              disabled={
                                index === list.length - 1 || downTarget < 0
                              }
                              onPress={() =>
                                run(
                                  controller.bookmarkMove(
                                    bookmark.id,
                                    downTarget
                                  )
                                )
                              }
                            />
                            <IconButton
                              label={tr("chrome.editBookmarkNamed", {
                                name: bookmark.title,
                              })}
                              icon="edit"
                              onPress={() => {
                                setBookmarkEditing(bookmark.id);
                                setBookmarkTitle(bookmark.title);
                                setBookmarkUrl(bookmark.url);
                              }}
                            />
                            <IconButton
                              label={tr("chrome.removeBookmarkNamed", {
                                name: bookmark.title,
                              })}
                              icon="close"
                              onPress={() =>
                                run(controller.bookmarkRemove(bookmark.id))
                              }
                            />
                          </View>
                        );
                      })}
                  </ScrollView>
                </DialogCard>
              )}
            </OverlaySheet>
            <OverlaySheet
              open={!!settings}
              onClose={() => setSettings(false)}
              bottomInset={keyboardInset}
              reducedMotion={reducedMotion}
            >
              {settings && (
                <SettingsDialog
                  query={settingsQuery}
                  onQueryChange={setSettingsQuery}
                  selectedId={settingsSection}
                  onSelect={setSettingsSection}
                  onClose={() => setSettings(false)}
                  saveStatus={uiPersistence.status}
                  onRetrySave={uiPersistence.retry}
                  sections={[
                    {
                      id: "browsing",
                      title: tr("category.browsing"),
                      description: tr("category.browsingDetail"),
                      keywords:
                        "language 언어 한국어 English search engine google naver duckduckgo restore pages text scale default browser 검색 엔진 기본 브라우저 글자 크기 external links Little Arc Space routing host pattern Air Traffic Control 외부 링크 리틀 아크 도메인 패턴 라우팅 규칙",
                      content: (
                        <>
                          <SettingsGroup first>
                          <SettingsRow
                            title={tr("language.title")}
                            summary={tr("language.detail")}
                            value={tr("language.current", {
                              language: tr(`language.${language}`),
                            })}
                          >
                            <View
                              className={cn("flex-row", "flex-wrap", "gap-md")}
                            >
                              {(["system", "ko", "en"] as const).map(
                                (choice) => {
                                  const active = (ui.language ?? "system") === choice;
                                  return (
                                    <Pressable
                                      key={choice}
                                      accessibilityRole="radio"
                                      accessibilityState={{
                                        checked: active,
                                        disabled: !uiHydrated,
                                      }}
                                      disabled={!uiHydrated}
                                      onPress={() =>
                                        updateUi({
                                          type: "setLanguage",
                                          language: choice,
                                        })
                                      }
                                      className={cn(
                                        "min-h-[36px] px-xl py-xs rounded-control border justify-center active:opacity-pressed",
                                        active
                                          ? "border-accent-strong bg-sunken-strong"
                                          : "border-hairline bg-surface-elevated"
                                      )}
                                    >
                                      <Text className={c.optionTitle}>
                                        {tr(`language.${choice}`)}
                                      </Text>
                                    </Pressable>
                                  );
                                }
                              )}
                            </View>
                          </SettingsRow>
                          <SettingsRow
                            last
                            title={tr("browsing.externalLinks")}
                            summary={tr("browsing.externalLinksHelp")}
                          >
                            <Switch
                              accessibilityLabel={tr("browsing.externalLinks")}
                              style={{ minWidth: TOUCH_TARGET.target, minHeight: TOUCH_TARGET.target }}
                              disabled={!uiHydrated}
                              value={ui.externalLinksInLittleArc}
                              onValueChange={(enabled) =>
                                updateUi({ type: "setExternalLinksInLittleArc", enabled })
                              }
                              trackColor={{ false: theme.switchOff, true: theme.accent }}
                              thumbColor={theme.surfaceElevated}
                            />
                          </SettingsRow>
                          </SettingsGroup>
                          <SpaceRouteSettings
                            rules={ui.spaceRoutes}
                            spaces={state?.workspaces ?? []}
                            activeId={state?.activeWorkspaceId}
                            disabled={!uiHydrated}
                            onChange={rules => updateUi({ type: "setSpaceRoutes", rules })}
                          />
                          <BrowserToolsPanel
                            section="browsing"
                            config={browser.config}
                            onSave={browser.saveConfig}
                            tabId={target ?? undefined}
                            url={targetUrl}
                            privateTab={
                              !!state?.tabs.find((tab) => tab.id === target)
                                ?.private
                            }
                            security={
                              target ? browser.security[target] : undefined
                            }
                            onError={setError}
                            onNotice={flashNotice}
                          />
                          <SettingsGroup heading={tr("browsing.searchEngine")}>
                            <View className="px-xxl pt-lg pb-sm">
                              <Text className={c.dialogHelp}>
                                {tr("browsing.searchEngineHelp")}
                              </Text>
                            </View>
                            {searchEngineOptions(ui.siteSearches).map(
                              ({ id: searchEngine, label }, index, engines) => {
                                const selected = ui.searchEngine === searchEngine;
                                return (
                                  <Pressable
                                    key={searchEngine}
                                    accessibilityRole="radio"
                                    accessibilityState={{
                                      checked: selected,
                                      disabled: !uiHydrated,
                                    }}
                                    disabled={!uiHydrated}
                                    className={cn(
                                      "min-h-[46px] px-xxl py-md flex-row items-center gap-lg active:opacity-pressed",
                                      index < engines.length - 1 &&
                                        "border-b-hairline-width border-b-hairline"
                                    )}
                                    onPress={() =>
                                      updateUi({
                                        type: "setSearchEngine",
                                        searchEngine,
                                      })
                                    }
                                  >
                                    <View
                                      className={cn(
                                        "size-[18px] rounded-full border-2 items-center justify-center",
                                        selected
                                          ? "border-accent-strong"
                                          : "border-hairline"
                                      )}
                                    >
                                      {selected && (
                                        <View className="size-[8px] rounded-full bg-accent-strong" />
                                      )}
                                    </View>
                                    <Text className={cn(c.optionTitle, "flex-1")}>
                                      {label}
                                    </Text>
                                  </Pressable>
                                );
                              }
                            )}
                          </SettingsGroup>
                          <SettingsGroup>
                            <SettingsRow
                              last
                              title={tr("browsing.remoteSuggestions")}
                              summary={tr("browsing.remoteSuggestionsHelp")}
                            >
                              <Switch
                                accessibilityLabel={tr("browsing.remoteSuggestions")}
                                disabled={!uiHydrated}
                                value={ui.remoteSuggestions}
                                onValueChange={(enabled) => updateUi({ type: "setRemoteSuggestions", enabled })}
                                trackColor={{ false: theme.switchOff, true: theme.accent }}
                                thumbColor={theme.surfaceElevated}
                              />
                            </SettingsRow>
                          </SettingsGroup>
                          <SiteSearchSettings
                            entries={ui.siteSearches}
                            disabled={!uiHydrated}
                            onChange={(siteSearches) =>
                              updateUi({ type: "setSiteSearches", siteSearches })
                            }
                          />
                        </>
                      ),
                    },
                    {
                      id: "appearance",
                      title: tr("category.appearance"),
                      description: tr("category.appearanceDetail"),
                      keywords:
                        "custom hex colour color theme palette space lavender warm sage midnight 세이지 한밤 padding px dp size layout display fullscreen toolbar bottom hybrid top 하단 하이브리드 상단 툴바 색 컬러 테마 여백 사이드바 크기 화면",
                      content: (
                        <>
                          <AppearanceSettings
                            ui={ui}
                            hydrated={uiHydrated}
                            spaceColor={activeColor ?? ""}
                            spaceName={
                              activeWorkspace?.name ?? "the current Space"
                            }
                            onChange={updateUi}
                          />
                          <SettingsGroup heading={tr("appearance.sidebar")}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={tr(
                              ui.sidebarCollapsed
                                ? "appearance.expandSidebar"
                                : "appearance.collapseSidebar"
                            )}
                            className={cn(
                              c.settingsAction,
                              "border-b-hairline-width border-b-hairline"
                            )}
                            accessibilityState={{ disabled: !uiHydrated }}
                            disabled={!uiHydrated}
                            onPress={toggleSidebar}
                          >
                            <View className={c.settingsToggleCopy}>
                              <Text className={c.optionTitle}>
                                {tr(
                                  ui.sidebarCollapsed
                                    ? "appearance.expandSidebar"
                                    : "appearance.collapseSidebar"
                                )}
                              </Text>
                              <Text className={c.optionDescription}>
                                {tr(
                                  ui.sidebarCollapsed
                                    ? "appearance.expandDetail"
                                    : "appearance.collapseDetail"
                                )}
                              </Text>
                            </View>
                            <ChromeIcon
                              name="chevronRight"
                              size={16}
                              color={theme.inkFaint}
                            />
                          </Pressable>
                          <View className={c.settingsAction}>
                            <View className={c.settingsToggleCopy}>
                              <Text className={c.optionTitle}>
                                {tr("appearance.sidebarWidth")}
                              </Text>
                              <Text className={c.optionDescription}>
                                {sidebarLimits.width < ui.sidebarWidth
                                  ? tr("appearance.fittedWidth", {
                                      width: ui.sidebarWidth,
                                    })
                                  : tr("appearance.sidebarWidthDetail")}
                              </Text>
                            </View>
                            <View className={c.stepperRow}>
                              <IconButton
                                label={tr("appearance.decreaseWidth")}
                                icon="minus"
                                disabled={
                                  !uiHydrated ||
                                  sidebarLimits.width <= sidebarLimits.min
                                }
                                onPress={() =>
                                  resizeSidebarTo(
                                    sidebarLimits.width - SIDEBAR_WIDTH_STEP
                                  )
                                }
                              />
                              <Text className={c.stepperValue}>
                                {sidebarLimits.width}dp
                              </Text>
                              <IconButton
                                label={tr("appearance.increaseWidth")}
                                icon="plus"
                                disabled={
                                  !uiHydrated ||
                                  sidebarLimits.width >= sidebarLimits.max
                                }
                                onPress={() =>
                                  resizeSidebarTo(
                                    sidebarLimits.width + SIDEBAR_WIDTH_STEP
                                  )
                                }
                              />
                            </View>
                          </View>
                          </SettingsGroup>
                          <SettingsGroup heading={tr("appearance.layout")}>
                          {FRAME_SIDES.map((side, index) => (
                            <View
                              key={side}
                              className={cn(
                                c.settingsAction,
                                index < FRAME_SIDES.length - 1 &&
                                  "border-b-hairline-width border-b-hairline"
                              )}
                            >
                              <View className={c.settingsToggleCopy}>
                                <Text className={c.optionTitle}>
                                  {tr("appearance.framePadding", {
                                    side: tr(`side.${side}`),
                                  })}
                                </Text>
                                <Text className={c.optionDescription}>
                                  {tr("appearance.frameDetail")}
                                </Text>
                              </View>
                              <View className={c.stepperRow}>
                                <IconButton
                                  label={tr("appearance.decreaseFrame", {
                                    side: tr(`side.${side}`),
                                  })}
                                  icon="minus"
                                  disabled={
                                    !uiHydrated ||
                                    ui.framePx[side] <= FRAME_PX_MIN
                                  }
                                  onPress={() =>
                                    updateUi({
                                      type: "setFramePx",
                                      side,
                                      value: ui.framePx[side] - FRAME_PX_STEP,
                                    })
                                  }
                                />
                                <Text className={c.stepperValue}>
                                  {ui.framePx[side]}px
                                </Text>
                                <IconButton
                                  label={tr("appearance.increaseFrame", {
                                    side: tr(`side.${side}`),
                                  })}
                                  icon="plus"
                                  disabled={
                                    !uiHydrated ||
                                    ui.framePx[side] >= FRAME_PX_MAX
                                  }
                                  onPress={() =>
                                    updateUi({
                                      type: "setFramePx",
                                      side,
                                      value: ui.framePx[side] + FRAME_PX_STEP,
                                    })
                                  }
                                />
                              </View>
                            </View>
                          ))}
                          </SettingsGroup>
                          <SettingsGroup heading={tr("appearance.display")}>
                          <Pressable
                            accessibilityRole="switch"
                            accessibilityLabel={tr("appearance.hideStatus")}
                            accessibilityState={{
                              checked: ui.fullscreen,
                              disabled: !uiHydrated,
                            }}
                            disabled={!uiHydrated}
                            className={cn(
                              c.settingsToggle,
                              "border-b-hairline-width border-b-hairline active:opacity-pressed"
                            )}
                            onPress={() =>
                              updateUi({
                                type: "setFullscreen",
                                fullscreen: !ui.fullscreen,
                              })
                            }
                          >
                            <View className={c.settingsToggleCopy}>
                              <Text className={c.optionTitle}>
                                {tr("appearance.hideStatus")}
                              </Text>
                              <Text className={c.optionDescription}>
                                {tr("appearance.hideStatusDetail")}
                              </Text>
                            </View>
                            <View
                              pointerEvents="none"
                              importantForAccessibility="no-hide-descendants"
                            >
                              <Switch
                                accessible={false}
                                value={ui.fullscreen}
                                trackColor={{
                                  false: theme.switchOff,
                                  true: theme.accent,
                                }}
                                thumbColor={theme.surfaceElevated}
                              />
                            </View>
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityState={{ disabled: !uiHydrated }}
                            disabled={!uiHydrated}
                            className={c.settingsAction}
                            onPress={() => updateUi({ type: "resetLayout" })}
                          >
                            <Text className={c.optionTitle}>
                              {tr("appearance.resetLayout")}
                            </Text>
                          </Pressable>
                          </SettingsGroup>
                        </>
                      ),
                    },
                    {
                      id: "website",
                      title: tr("category.website"),
                      description: tr("category.websiteDetail"),
                      keywords:
                        "desktop reload connection certificate location camera microphone notifications autoplay 사이트 권한 카메라 마이크 위치 데스크톱",
                      content: (
                        <>
                          <BrowserToolsPanel
                            section="website"
                            config={browser.config}
                            onSave={browser.saveConfig}
                            tabId={target ?? undefined}
                            url={targetUrl}
                            privateTab={
                              !!state?.tabs.find((tab) => tab.id === target)
                                ?.private
                            }
                            security={
                              target ? browser.security[target] : undefined
                            }
                            onError={setError}
                            onNotice={flashNotice}
                          />
                        </>
                      ),
                    },
                    {
                      id: "permissions",
                      title: tr("category.permissions"),
                      description: tr("category.permissionsDetail"),
                      keywords:
                        "permission camera microphone location notifications autoplay 권한 허용 카메라 마이크 위치 알림 자동 재생",
                      content: (
                        <>
                          <ConsentSettings
                            rules={siteRules}
                            siteUrl={targetUrl}
                            privateSite={
                              !!state?.tabs.find((tab) => tab.id === target)
                                ?.private
                            }
                            onAutoplayChange={async (origin, decision) => {
                              if (!platform.resetSitePermission)
                                throw new Error(tr("consent.rebuildRequired"));
                              await platform.resetSitePermission(
                                origin,
                                "autoplay"
                              );
                              if (decision)
                                await sitePermissions.decide(
                                  origin,
                                  "autoplay",
                                  decision
                                );
                              else
                                await sitePermissions.revoke(
                                  origin,
                                  "autoplay"
                                );
                              setPermissionRulesVersion((v) => v + 1);
                            }}
                            onRevoke={async (origin, kind) => {
                              if (!platform.resetSitePermission)
                                throw new Error(tr("consent.rebuildRequired"));
                              await platform.resetSitePermission(origin, kind);
                              await sitePermissions.revoke(origin, kind);
                              setPermissionRulesVersion((v) => v + 1);
                            }}
                            onClearAll={async () => {
                              if (!platform.resetSitePermission)
                                throw new Error(tr("consent.rebuildRequired"));
                              await platform.resetSitePermission(null, null);
                              await sitePermissions.clearAll();
                              setPermissionRulesVersion((v) => v + 1);
                            }}
                          />
                        </>
                      ),
                    },
                    {
                      id: "extensions",
                      title: tr("category.extensions"),
                      description: tr("category.extensionsDetail"),
                      keywords:
                        "extension addons ublock ads blocker permissions 확장 광고 차단 설치 권한",
                      content: (
                        <ExtensionsSettings
                          tabId={target ?? null}
                          privateTab={
                            !!state?.tabs.find((tab) => tab.id === target)
                              ?.private
                          }
                        />
                      ),
                    },
                    {
                      id: "privacy",
                      title: tr("category.privacy"),
                      description: tr("category.privacyDetail"),
                      keywords:
                        "cookies storage cache clear standard strict tracking protection dns doh secure resolver 개인정보 보안 쿠키 추적 데이터 삭제",
                      content: (
                        <>
                          <BrowserToolsPanel
                            section="privacy"
                            config={browser.config}
                            onSave={browser.saveConfig}
                            tabId={target ?? undefined}
                            url={targetUrl}
                            privateTab={
                              !!state?.tabs.find((tab) => tab.id === target)
                                ?.private
                            }
                            security={
                              target ? browser.security[target] : undefined
                            }
                            onError={setError}
                            onNotice={flashNotice}
                          />
                        </>
                      ),
                    },
                    {
                      id: "data",
                      title: tr("category.data"),
                      description: tr("category.dataDetail"),
                      keywords:
                        "downloads history bookmarks favorites archive backup restore 파일 다운로드 기록 북마크 백업 내보내기 가져오기",
                      content: (
                        <>
                          <BrowserToolsPanel
                            section="downloads"
                            config={browser.config}
                            onSave={browser.saveConfig}
                            tabId={target ?? undefined}
                            url={targetUrl}
                            privateTab={
                              !!state?.tabs.find((tab) => tab.id === target)
                                ?.private
                            }
                            security={
                              target ? browser.security[target] : undefined
                            }
                            onError={setError}
                            onNotice={flashNotice}
                          />
                          <BrowserDataPanel
                            controller={controller}
                            ui={ui}
                            hydrated={uiHydrated}
                            onPresentation={async ({
                              schema: _schema,
                              ...appearance
                            }, palettes) => {
                              const {
                                colorSource: _source,
                                customColor: _color,
                                ...current
                              } = currentUi.current;
                              const next = { ...current, ...appearance, ...(palettes && { spacePalettes: { ...current.spacePalettes, ...palettes } }) };
                              await uiPersistence.persist(next);
                              // Keep non-presentation changes made while the import was saving.
                              const {
                                colorSource: _latestSource,
                                customColor: _latestColor,
                                ...latest
                              } = currentUi.current;
                              updateUi({
                                type: "restore",
                                preferences: { ...latest, ...appearance, ...(palettes && { spacePalettes: { ...latest.spacePalettes, ...palettes } }) },
                              });
                            }}
                            onError={setError}
                            onNotice={flashNotice}
                          />
                          <SettingsGroup heading={tr("data.title")}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={tr("data.history")}
                            className={c.settingsAction}
                            onPress={() => {
                              openSettingsChild("history");
                              setHistoryOpen(true);
                            }}
                          >
                            <View className={c.settingsToggleCopy}>
                              <Text className={c.optionTitle}>
                                {tr("data.history")}
                              </Text>
                              <Text className={c.optionDescription}>
                                {tr("data.historyDetail")}
                              </Text>
                            </View>
                            <ChromeIcon
                              name="chevronRight"
                              size={16}
                              color={theme.inkFaint}
                            />
                          </Pressable>
                          </SettingsGroup>
                          <SettingsGroup heading={tr("data.bookmarksTitle")}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={tr("data.bookmarks")}
                            className={c.settingsAction}
                            onPress={() => {
                              openSettingsChild("bookmarks");
                              setBookmarkManager(true);
                            }}
                          >
                            <View className={c.settingsToggleCopy}>
                              <Text className={c.optionTitle}>
                                {tr("data.bookmarks")}
                              </Text>
                              <Text className={c.optionDescription}>
                                {tr("data.bookmarksDetail")}
                              </Text>
                            </View>
                            <ChromeIcon
                              name="chevronRight"
                              size={16}
                              color={theme.inkFaint}
                            />
                          </Pressable>
                          </SettingsGroup>
                        </>
                      ),
                    },
                    {
                      id: "sync",
                      title: tr("category.sync"),
                      description: tr("category.syncDetail"),
                      keywords:
                        "firefox sync bookmarks zen account 파이어폭스 동기화 북마크 계정",
                      content: (
                        <SyncSettingsSection
                          state={syncPanelState}
                          platformAvailable={syncPlatformAvailable}
                          onConnect={startSyncConnect}
                          onCancelConnect={cancelSyncConnect}
                          onSyncNow={syncNow}
                          onDisconnect={disconnectSync}
                        />
                      ),
                    },
                    {
                      id: "media",
                      title: tr("category.media"),
                      description: tr("category.mediaDetail"),
                      keywords:
                        "video pip auto media picture in picture playback 영상 비디오 미디어 재생",
                      content: (
                        <>
                          <PictureInPictureSettings
                            state={pip.state}
                            externalBusy={externalPipBusy}
                            enabled={ui.autoPictureInPicture}
                            hydrated={uiHydrated}
                            hasTab={!!pipTab && browser.ready}
                            onToggle={() =>
                              updateUi({
                                type: "setAutoPictureInPicture",
                                enabled: !ui.autoPictureInPicture,
                              })
                            }
                            onEnter={enterPictureInPicture}
                            onOpenSettings={() => {
                              void pip.openSettings();
                            }}
                          />
                        </>
                      ),
                    },
                    {
                      id: "advanced",
                      title: tr("category.advanced"),
                      description: tr("category.advancedDetail"),
                      keywords:
                        "memory keep alive release tabs archive inactive boosts css commands keyboard shortcuts 메모리 탭 자동 보관 보관함 아카이브 단축키 키보드",
                      content: (
                        <>
                          <BrowserToolsPanel
                            section="memory"
                            archive={uiHydrated ? {
                              days: ui.tabArchiveDays,
                              onChange: days => updateUi({ type: "setTabArchiveDays", days }),
                            } : undefined}
                            config={browser.config}
                            onSave={browser.saveConfig}
                            tabId={target ?? undefined}
                            url={targetUrl}
                            privateTab={
                              !!state?.tabs.find((tab) => tab.id === target)
                                ?.private
                            }
                            security={
                              target ? browser.security[target] : undefined
                            }
                            onError={setError}
                            onNotice={flashNotice}
                          />
                          <SettingsGroup heading={tr("advanced.boostsTitle")}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={tr("advanced.boosts")}
                            className={c.settingsAction}
                            onPress={() => {
                              openSettingsChild("boosts");
                              setBoostsOpen(true);
                            }}
                          >
                            <View className={c.settingsToggleCopy}>
                              <Text className={c.optionTitle}>
                                {tr("advanced.boosts")}
                              </Text>
                              <Text className={c.optionDescription}>
                                {tr("advanced.boostsDetail")}
                              </Text>
                            </View>
                            <View className="flex-row items-center gap-sm">
                              {ui.boosts.length > 0 && (
                                <Text className="px-sm py-[2px] rounded-chip bg-surface-elevated border border-hairline text-small font-semibold text-ink-muted">
                                  {ui.boosts.length}
                                </Text>
                              )}
                              <ChromeIcon
                                name="chevronRight"
                                size={16}
                                color={theme.inkFaint}
                              />
                            </View>
                          </Pressable>
                          </SettingsGroup>
                          <SettingsGroup heading={tr("advanced.commandsTitle")}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={tr("advanced.commands")}
                            className={cn(
                              c.settingsAction,
                              "border-b-hairline-width border-b-hairline"
                            )}
                            onPress={() => {
                              setSettings(false);
                              setPalette(true);
                            }}
                          >
                            <View className={c.settingsToggleCopy}>
                              <Text className={c.optionTitle}>
                                {tr("advanced.commands")}
                              </Text>
                              <Text className={c.optionDescription}>
                                {tr("advanced.commandsDetail")}
                              </Text>
                            </View>
                            <ChromeIcon
                              name="chevronRight"
                              size={16}
                              color={theme.inkFaint}
                            />
                          </Pressable>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={tr("advanced.keyboard")}
                            className={c.settingsAction}
                            onPress={openKeyboard}
                          >
                            <View className={c.settingsToggleCopy}>
                              <Text className={c.optionTitle}>
                                {tr("advanced.keyboard")}
                              </Text>
                              <Text className={c.optionDescription}>
                                {tr("advanced.keyboardDetail")}
                              </Text>
                            </View>
                            <ChromeIcon
                              name="chevronRight"
                              size={16}
                              color={theme.inkFaint}
                            />
                          </Pressable>
                          </SettingsGroup>
                        </>
                      ),
                    },
                  ]}
                />
              )}
            </OverlaySheet>
            <OverlaySheet
              open={!!boostsOpen}
              onClose={() =>
                closeSettingsChild("boosts", () => setBoostsOpen(false))
              }
              bottomInset={keyboardInset}
              reducedMotion={reducedMotion}
            >
              <BoostsDialog
                boosts={ui.boosts}
                onSave={(boosts) => {
                  updateUi({ type: "setBoosts", boosts });
                  closeSettingsChild("boosts", () => setBoostsOpen(false));
                }}
                onClose={() =>
                  closeSettingsChild("boosts", () => setBoostsOpen(false))
                }
              />
            </OverlaySheet>
            <OverlaySheet
              open={!!keys}
              onClose={() =>
                closeSettingsChild("keyboard", () => setKeys(false))
              }
              bottomInset={keyboardInset}
              reducedMotion={reducedMotion}
            >
              {keys && (
                <KeyboardSettings
                  bindings={state?.keyBindings ?? []}
                  commands={registry.entries(language)}
                  onDefaults={() => controller.defaultKeymap()}
                  onSave={(bindings) => controller.keymap(bindings)}
                  onClose={() =>
                    closeSettingsChild("keyboard", () => setKeys(false))
                  }
                />
              )}
            </OverlaySheet>
          </SafeAreaView>
          <BrowserContentMenu
            request={browser.context}
            sourcePrivate={
              !!browser.context &&
              !!state?.tabs.find((tab) => tab.id === browser.context!.tabId)
                ?.private
            }
            onClose={browser.closeContext}
            onChoose={browser.selectContext}
          />
          </SafeInsetsContext.Provider>
        </ThemeScope>
      </ThemeContext.Provider>
    </I18nContext.Provider>
  );
}
