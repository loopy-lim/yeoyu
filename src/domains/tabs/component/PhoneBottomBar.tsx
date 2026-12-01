import React from "react";
import { Animated, Pressable, ScrollView, Text, View } from "react-native";
import { AddressTrigger } from "@/domains/navigation/component/AddressTrigger";
import { ExtensionActionsBar } from "@/domains/extensions/component/ExtensionActionsBar";
import { Favicon } from "@/domains/navigation/component/Favicon";
import { ChromeIcon, type IconName } from "@/shared/ui/component/ChromeIcon";
import { appClasses } from "@/shared/ui/constants/appStyles";
import { useI18n } from "@/shared/i18n/component/i18nContext";
import { cn } from "@/shared/ui/lib/cn";
import { controlVariants } from "@/shared/ui/lib/variants";
import { hitSlopForTarget } from "@/shared/ui/lib/touchTargets";
import { useTierSizes } from "@/shared/ui/component/ThemeScope";
import type { ExtensionToolbarAction } from "@/domains/extensions/hooks/browserExtensionActions";
import type { BrowserSecurity } from "@/app/hooks/useBrowserWorkflows";
import type { ToolbarTabSwipeBinding } from "@/domains/tabs/hooks/useToolbarTabSwipe";
import type { TabSwipePreview } from "@/domains/tabs/query/tabSwipe";

// Same target math as the compact toolbar's IconButton (issue #24): slop
// follows the tier that paints size-icon-button (phone 44dp → 2, tablet
// 34dp → 7). The tablet figure on a phone covers the next control. The
// h-toolbar row caps the effective height. The press stays a plain
// Pressable like the rail items — no scale spring.
function BarButton({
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
}) {
  const iconVisual = useTierSizes().iconButton;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected: active }}
      disabled={disabled}
      hitSlop={hitSlopForTarget(iconVisual)}
      onPress={onPress}
      className={cn(
        controlVariants({ size: "icon", disabled }),
        active && "bg-sunken-strong border border-accent-strong",
        "active:opacity-pressed"
      )}
    >
      <ChromeIcon
        name={icon}
        className={active ? "text-accent-strong" : undefined}
      />
    </Pressable>
  );
}

export function TabSwipePreviewBadge({
  preview,
}: {
  preview: TabSwipePreview | null;
}) {
  if (!preview) return null;
  return (
    <View pointerEvents="none" className={appClasses.tabSwipeOverlay}>
      <View
        className={cn(
          appClasses.tabSwipeBadge,
          preview.ready && appClasses.tabSwipeBadgeReady
        )}
      >
        {preview.delta === -1 && (
          <ChromeIcon
            name="back"
            size={14}
            className={preview.ready ? "text-accent-strong" : "text-ink-muted"}
          />
        )}
        <Text numberOfLines={1} className={appClasses.tabSwipeBadgeLabel}>
          {preview.title}
        </Text>
        {preview.delta === 1 && (
          <ChromeIcon
            name="forward"
            size={14}
            className={preview.ready ? "text-accent-strong" : "text-ink-muted"}
          />
        )}
      </View>
    </View>
  );
}

// Phone compact chrome (issue #19), bottom mode: the canvasToolbar row
// docks at the screen bottom instead of the content top. Back, forward,
// reload/stop, extension actions and the address pill mirror that row; the
// trailing Space button opens the bottom sheet.
export function PhoneBottomBar({
  canGoBack,
  canGoForward,
  loading,
  onBack,
  onForward,
  onReloadStop,
  url,
  security,
  readerAvailable = false,
  readerActive = false,
  onToggleReader,
  extensionActions,
  onOpenExtensionAction,
  onAddressPress,
  onOpenSpaces,
  tabSwipe,
}: {
  canGoBack: boolean;
  canGoForward: boolean;
  loading: boolean;
  onBack: () => void;
  onForward: () => void;
  onReloadStop: () => void;
  url: string;
  security: BrowserSecurity | undefined;
  readerAvailable?: boolean;
  readerActive?: boolean;
  onToggleReader?: () => void;
  extensionActions: ExtensionToolbarAction[];
  onOpenExtensionAction: (
    action: ExtensionToolbarAction,
    anchor: { x: number; y: number }
  ) => void;
  onAddressPress: () => void;
  onOpenSpaces: () => void;
  tabSwipe?: ToolbarTabSwipeBinding;
}) {
  const { tr } = useI18n();
  return (
    <View
      className={appClasses.phoneBottomBar}
      {...(tabSwipe?.panHandlers ?? {})}
    >
      <Animated.View
        className={appClasses.compactNavigation}
        style={
          tabSwipe
            ? { transform: [{ translateX: tabSwipe.offsetX }] }
            : undefined
        }
      >
        <BarButton
          label={tr("chrome.back")}
          icon="back"
          onPress={onBack}
          disabled={!canGoBack}
        />
        <BarButton
          label={tr("chrome.forward")}
          icon="forward"
          onPress={onForward}
          disabled={!canGoForward}
        />
        <BarButton
          label={tr(loading ? "chrome.stop" : "chrome.reload")}
          icon={loading ? "close" : "reload"}
          onPress={onReloadStop}
        />
        <AddressTrigger
          compact
          url={url}
          security={security}
          onPress={onAddressPress}
        />
        {onToggleReader && (
          <BarButton
            label={tr(
              readerActive ? "chrome.readerModeExit" : "chrome.readerMode"
            )}
            icon="reader"
            onPress={onToggleReader}
            disabled={!readerAvailable}
            active={readerActive}
          />
        )}
        <ExtensionActionsBar
          actions={extensionActions}
          onOpen={onOpenExtensionAction}
        />
      </Animated.View>
      <BarButton
        label={tr("chrome.openSpaces")}
        icon="space"
        onPress={onOpenSpaces}
      />
      <TabSwipePreviewBadge preview={tabSwipe?.preview ?? null} />
    </View>
  );
}

export interface HybridBarTab {
  id: string;
  title: string;
  url: string;
  active: boolean;
  playing: boolean;
}

// Phone compact chrome (issue #19), hybrid mode: the top canvasToolbar
// keeps navigation and the address pill while this bottom strip puts tab
// switching, new tab, settings and Space selection within thumb reach.
export function PhoneHybridBar({
  tabs,
  onSelectTab,
  onLongPressTab,
  onNewTab,
  onOpenSettings,
  onOpenSpaces,
}: {
  tabs: HybridBarTab[];
  onSelectTab: (id: string) => void;
  onLongPressTab?: (id: string, x: number, y: number) => void;
  onNewTab: () => void;
  onOpenSettings: () => void;
  onOpenSpaces: () => void;
}) {
  const { tr } = useI18n();
  return (
    <View className={appClasses.phoneBottomBar}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        className={appClasses.phoneHybridTabs}
        contentContainerClassName={appClasses.phoneHybridTabsContent}
      >
        {tabs.map((tab) => (
          <Pressable
            key={tab.id}
            accessibilityRole="button"
            accessibilityLabel={tr("chrome.tabNamed", { name: tab.title })}
            accessibilityState={{ selected: tab.active }}
            hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
            onPress={() => onSelectTab(tab.id)}
            onLongPress={
              onLongPressTab
                ? (event) =>
                    onLongPressTab(
                      tab.id,
                      event.nativeEvent.pageX,
                      event.nativeEvent.pageY
                    )
                : undefined
            }
            className={cn(
              appClasses.phoneHybridTab,
              tab.active && appClasses.phoneHybridTabActive
            )}
          >
            {tab.playing ? (
              <ChromeIcon name="play" className="size-[16px]" />
            ) : (
              <Favicon
                url={tab.url}
                fallback={tab.title.slice(0, 1).toUpperCase()}
                size={16}
                radius={4}
              />
            )}
            {tab.active && (
              <Text numberOfLines={1} className={appClasses.phoneHybridTabLabel}>
                {tab.title}
              </Text>
            )}
          </Pressable>
        ))}
      </ScrollView>
      <BarButton
        label={tr("chrome.newTab")}
        icon="plus"
        onPress={onNewTab}
      />
      <BarButton
        label={tr("chrome.settings")}
        icon="settings"
        onPress={onOpenSettings}
      />
      <BarButton
        label={tr("chrome.openSpaces")}
        icon="space"
        onPress={onOpenSpaces}
      />
    </View>
  );
}
