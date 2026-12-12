import React, { useState } from "react";
import type { TabView } from "../lib/tabArchive";
import { FlatList, Image, Pressable, Text, View } from "react-native";
import type { Tab, Workspace } from "@generated/types";
import { favicons } from "@/domains/navigation/lib/favicons";
import { sidebarAddressLabel } from "@/domains/workspaces/lib/sidebarModel";
import { useI18n } from "@/shared/i18n/component/i18nContext";
import { ChromeIcon } from "@/shared/ui/component/ChromeIcon";
import { DialogHeader } from "@/shared/ui/component/DialogHeader";
import { appClasses } from "@/shared/ui/constants/appStyles";
import { dialogControls } from "@/shared/ui/constants/dialogControls";
import { cn } from "@/shared/ui/lib/cn";

export function TabOverview({
  tabs, archived, view, onView, workspaces, activeId, privateMode, label, onSelect, onCloseTab, onClose,
}: {
  tabs: readonly Tab[];
  archived?: readonly Tab[];
  view: TabView;
  onView(view: TabView): void;
  workspaces: readonly Workspace[];
  activeId: string | null | undefined;
  privateMode: boolean;
  label(tab: Tab): string;
  onSelect(id: string): void;
  onCloseTab(id: string): void;
  onClose(): void;
}) {
  const { tr } = useI18n();
  const [showArchive, setShowArchive] = useState(false);
  const archive = privateMode ? undefined : archived;
  const restoring = showArchive && !!archive;
  const open = (restoring ? archive : tabs).filter((tab) => !tab.panel && !tab.suspended && !!tab.private === privateMode);
  const grid = view === "grid";
  const names = new Map(workspaces.map((space) => [space.id, space.name]));
  const archiveTitle = tr("tabs.archived", { count: archive?.length ?? 0 });
  const openTitle = tr(privateMode ? "chrome.privateTabs" : "chrome.openTabs");
  const archiveToggle = restoring ? openTitle : archiveTitle;
  const controls = (
    <View className="flex-row flex-wrap gap-xs pb-sm">
      <View accessibilityRole="radiogroup" accessibilityLabel={tr("tabs.view")} className="flex-row flex-wrap gap-xs">
        {(["list", "grid"] as const).map(mode => (
          <Pressable key={mode} accessibilityRole="radio" accessibilityState={{ checked: mode === view }}
            accessibilityLabel={tr(mode === "grid" ? "tabs.grid" : "tabs.list")} onPress={() => onView(mode)}
            className={cn("min-h-[44px] justify-center rounded-control border px-lg", mode === view ? "bg-sunken-strong border-accent-strong" : "border-hairline")}>
            <Text className={dialogControls.rowTitle}>{tr(mode === "grid" ? "tabs.grid" : "tabs.list")}</Text>
          </Pressable>
        ))}
      </View>
      {archive && <Pressable accessibilityRole="button" accessibilityLabel={archiveToggle} onPress={() => setShowArchive(!restoring)}
        className="min-h-[44px] justify-center rounded-control px-lg active:bg-field-on-chrome">
        <Text className={dialogControls.rowTitle}>{archiveToggle}</Text>
      </Pressable>}
    </View>
  );
  return <>
    <DialogHeader
      title={<Text accessibilityRole="header" accessibilityLiveRegion="polite" className={cn(appClasses.dialogTitle, "flex-1")}>
        {restoring ? archiveTitle : openTitle}
      </Text>}
      closeLabel={tr("chrome.closeTabSwitcher")}
      onClose={onClose}
    />
    <FlatList
      key={`${view}:${restoring}`}
      ListHeaderComponent={controls}
      className="shrink"
      data={open}
      keyExtractor={(item) => item.id}
      ListEmptyComponent={restoring ? <Text className="text-body text-ink-muted py-lg">{tr("tabs.emptyArchive")}</Text> : undefined}
      numColumns={grid ? 2 : 1}
      renderItem={({ item }) => {
        const active = activeId === item.id;
        const title = label(item);
        const host = sidebarAddressLabel(item.url);
        const icon = !grid || item.private ? null : favicons.peekForUrl(item.url);
        const space = item.private ? tr("chrome.private") : item.favorite ? undefined : names.get(item.workspaceId);
        const name = [title, host !== title && host, space].filter(Boolean).join(" · ");
        return (
          <View className={cn("p-xs", grid ? "w-1/2" : "w-full")}>
            <View className={cn(
              "flex-1 rounded-tile border border-hairline bg-sunken",
              active && "border-accent-strong bg-sunken-strong"
            )}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr(restoring ? "tabs.restore" : "chrome.tabNamed", { name })}
                accessibilityState={{ selected: active }}
                className={cn("flex-1 px-lg py-md gap-xs active:opacity-pressed", grid ? "min-h-[120px]" : "min-h-[60px] justify-center pr-[44px]")}
                onPress={() => onSelect(item.id)}
              >
                {grid && <View className="h-[44px] justify-center pr-[44px]">
                  {icon ? <Image source={{ uri: icon }} className="size-[28px] rounded-control" /> : (
                    <ChromeIcon name={item.private ? "private" : item.favorite ? "star" : "space"} size={24} />
                  )}
                </View>}
                <Text className={dialogControls.rowTitle} numberOfLines={2}>{restoring ? tr("tabs.restore", { name: title }) : title}</Text>
                {!!host && host !== title && <Text className="text-body text-ink-muted" numberOfLines={1}>{host}</Text>}
                {!!space && <Text className="text-small text-ink-muted" numberOfLines={1}>{space}</Text>}
              </Pressable>
              {!restoring && <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr("chrome.closeNamedTab", { name })}
                onPress={() => onCloseTab(item.id)}
                className="absolute top-0 right-0 size-[44px] items-center justify-center rounded-control active:bg-field-on-chrome"
              >
                <ChromeIcon name="close" size={16} />
              </Pressable>}
            </View>
          </View>
        );
      }}
    />
  </>;
}
