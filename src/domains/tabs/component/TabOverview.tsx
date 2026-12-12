import React from "react";
import { FlatList, Image, Pressable, Text, View } from "react-native";
import type { Tab, Workspace } from "@generated/types";
import { favicons } from "@/domains/navigation/lib/favicons";
import { sidebarAddressLabel } from "@/domains/workspaces/lib/sidebarModel";
import { useI18n } from "@/shared/i18n/component/i18nContext";
import { ChromeIcon } from "@/shared/ui/component/ChromeIcon";
import { dialogControls } from "@/shared/ui/constants/dialogControls";
import { cn } from "@/shared/ui/lib/cn";

export function TabOverview({
  tabs, workspaces, activeId, privateMode, label, onSelect, onCloseTab,
}: {
  tabs: readonly Tab[];
  workspaces: readonly Workspace[];
  activeId: string | null | undefined;
  privateMode: boolean;
  label(tab: Tab): string;
  onSelect(id: string): void;
  onCloseTab(id: string): void;
}) {
  const { tr } = useI18n();
  const open = tabs.filter((tab) => !tab.panel && !tab.suspended && !!tab.private === privateMode);
  const names = new Map(workspaces.map((space) => [space.id, space.name]));
  return (
    <FlatList
      className="shrink"
      data={open}
      keyExtractor={(item) => item.id}
      numColumns={2}
      renderItem={({ item }) => {
        const active = activeId === item.id;
        const title = label(item);
        const host = sidebarAddressLabel(item.url);
        const icon = item.private ? null : favicons.peekForUrl(item.url);
        const space = item.private ? tr("chrome.private") : item.favorite ? undefined : names.get(item.workspaceId);
        const name = [title, host !== title && host, space].filter(Boolean).join(" · ");
        return (
          <View className="w-1/2 p-xs">
            <View className={cn(
              "flex-1 rounded-tile border border-hairline bg-sunken",
              active && "border-accent-strong bg-sunken-strong"
            )}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr("chrome.tabNamed", { name })}
                accessibilityState={{ selected: active }}
                className="flex-1 min-h-[120px] px-lg py-md gap-xs active:opacity-pressed"
                onPress={() => onSelect(item.id)}
              >
                <View className="h-[44px] justify-center pr-[44px]">
                  {icon ? <Image source={{ uri: icon }} className="size-[28px] rounded-control" /> : (
                    <ChromeIcon name={item.private ? "private" : item.favorite ? "star" : "space"} size={24} />
                  )}
                </View>
                <Text className={dialogControls.rowTitle} numberOfLines={2}>{title}</Text>
                {!!host && host !== title && <Text className="text-body text-ink-muted" numberOfLines={1}>{host}</Text>}
                {!!space && <Text className="text-small text-ink-muted" numberOfLines={1}>{space}</Text>}
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr("chrome.closeNamedTab", { name })}
                onPress={() => onCloseTab(item.id)}
                className="absolute top-0 right-0 size-[44px] items-center justify-center rounded-control active:bg-field-on-chrome"
              >
                <ChromeIcon name="close" size={16} />
              </Pressable>
            </View>
          </View>
        );
      }}
    />
  );
}
