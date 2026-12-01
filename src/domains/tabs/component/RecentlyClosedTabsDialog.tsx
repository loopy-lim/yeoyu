import React from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import type { Workspace } from "@generated/types";
import { Favicon } from "@/domains/navigation/component/Favicon";
import { useI18n } from "@/shared/i18n/component/i18nContext";
import { DialogCard } from "@/shared/ui/component/DialogCard";
import { DialogHeader } from "@/shared/ui/component/DialogHeader";
import { dialogControls } from "@/shared/ui/constants/dialogControls";
import { closedTabKey, groupClosedTabs, type ClosedTab } from "../lib/recentlyClosedTabs";

export function RecentlyClosedTabsDialog({ entries, storageError, workspaces, activeId, onReopen, onClose }: {
  entries: ClosedTab[] | null;
  storageError: boolean;
  workspaces: Workspace[];
  activeId?: string;
  onReopen: (key: string) => void;
  onClose: () => void;
}) {
  const { tr } = useI18n();
  const groups = groupClosedTabs(entries ?? [], workspaces, activeId);
  return (
    <DialogCard variant="dialog" className="max-w-[560px]">
      <DialogHeader
        title={<Text className={dialogControls.title}>{tr("closedTabs.title")}</Text>}
        closeLabel={tr("common.close")}
        onClose={onClose}
      />
      <ScrollView className="max-h-[420px]" keyboardShouldPersistTaps="handled">
        {storageError && <Text accessibilityLiveRegion="polite" className={dialogControls.emptyState}>{tr("closedTabs.storageError")}</Text>}
        {!storageError && groups.length === 0 && (
          <Text accessibilityLiveRegion="polite" className={dialogControls.emptyState}>
            {tr(entries === null ? "closedTabs.loading" : "closedTabs.empty")}
          </Text>
        )}
        {groups.map(({ id, name, rows }) => (
          <View key={id ?? "deleted"}>
            <Text accessibilityRole="header" className="px-lg pt-md pb-xs text-ink-muted text-input font-semibold">
              {name ?? tr("closedTabs.deletedSpaces")}
            </Text>
            {rows.map((entry) => {
              const key = closedTabKey(entry);
              return (
                <Pressable
                  key={key}
                  accessibilityRole="button"
                  accessibilityLabel={tr("closedTabs.reopen", { title: entry.title || entry.url })}
                  accessibilityHint={id === null ? tr("closedTabs.reopenHere") : undefined}
                  onPress={() => onReopen(key)}
                  className="min-h-bookmark-row flex-row items-center gap-lg px-lg py-sm border-b-hairline-width border-b-hairline active:bg-sunken focus:bg-sunken"
                >
                  <Favicon url={entry.url} fallback="globe" size={16} radius={4} />
                  <View className="flex-1 min-w-0">
                    <Text numberOfLines={1} className={dialogControls.rowTitle}>{entry.title || entry.url}</Text>
                    <Text numberOfLines={1} className={dialogControls.rowMeta}>{entry.url}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </ScrollView>
    </DialogCard>
  );
}
