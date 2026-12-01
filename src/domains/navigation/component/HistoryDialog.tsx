import React, { memo, useCallback, useState } from "react";
import { Pressable, FlatList, Text, View, type ListRenderItemInfo } from "react-native";
import { Favicon } from "@/domains/navigation/component/Favicon";
import { ChromeIcon } from "@/shared/ui/component/ChromeIcon";
import { FolderDisclosure } from "@/shared/ui/component/FolderDisclosure";
import type { SyncedHistoryVisit } from "@/domains/sync/lib/model";
import { DialogCard } from "@/shared/ui/component/DialogCard";
import { DialogHeader } from "@/shared/ui/component/DialogHeader";
import type { HistoryEntry } from "@/domains/navigation/lib/history";
import { cn } from "@/shared/ui/lib/cn";
import { useI18n } from "@/shared/i18n/component/i18nContext";
import { dialogControls } from "@/shared/ui/constants/dialogControls";

const dialogClasses = {
  historyList: "max-h-[420px]",
  historyRow:
    "min-h-bookmark-row flex-row items-center gap-lg px-lg py-sm border-b-hairline-width border-b-hairline active:bg-sunken",
  historySectionHeader:
    "min-h-[44px] flex-row items-center gap-sm px-lg pt-md pb-xs active:opacity-pressed",
  grow: "flex-1",
};

const historyKey = (entry: HistoryEntry) => `${entry.at}:${entry.url}`;
const HistoryRow = memo(function HistoryRow({
  entry,
  onOpen,
}: {
  entry: HistoryEntry;
  onOpen: (url: string) => void;
}) {
  const { tr } = useI18n();
  const open = useCallback(() => onOpen(entry.url), [entry.url, onOpen]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tr("dialog.openHistoryEntry", { title: entry.title })}
      className={dialogClasses.historyRow}
      onPress={open}
    >
      <Favicon
        url={entry.url}
        fallback="globe"
        size={16}
        radius={4}
      />
      <View className={dialogClasses.grow}>
        <Text numberOfLines={1} className={dialogControls.rowTitle}>
          {entry.title || entry.url}
        </Text>
        <Text numberOfLines={1} className={dialogControls.rowMeta}>
          {entry.url}
        </Text>
      </View>
      <Text className={dialogControls.rowMeta}>
        {new Date(entry.at).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        })}
      </Text>
    </Pressable>
  );
});

/** "From Other Devices" section inside the history dialog: the newest
 *  synced visits (receive-only Firefox/Zen history), folded by default so
 *  the local history list keeps its place. Rows reuse HistoryRow. */
function SyncedHistorySection({
  visits,
  onOpen,
}: {
  visits: readonly SyncedHistoryVisit[];
  onOpen: (url: string) => void;
}) {
  const { tr } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr("sync.historyHeader")}
        accessibilityState={{ expanded: open }}
        className={dialogClasses.historySectionHeader}
        onPress={() => setOpen((value) => !value)}
      >
        <ChromeIcon
          className="size-[12px] text-ink-faint"
          name={open ? "chevronDown" : "chevronRight"}
        />
        <ChromeIcon className="size-[12px] text-ink-faint" name="sync" />
        <Text className="text-ink-muted text-input font-semibold">
          {tr("sync.historyHeader")}
        </Text>
      </Pressable>
      <FolderDisclosure open={open}>
        <View>
          {visits.map((visit) => (
            <HistoryRow
              key={visit.id}
              entry={{ url: visit.url, title: visit.title, at: visit.visitedAtMs }}
              onOpen={onOpen}
            />
          ))}
        </View>
      </FolderDisclosure>
    </View>
  );
}

export function HistoryDialog({
  entries,
  syncedVisits,
  onOpen,
  onShowClosed,
  onClear,
  onClose,
}: {
  entries: HistoryEntry[];
  /** Newest synced history visits (receive-only); hidden while null/empty. */
  syncedVisits?: readonly SyncedHistoryVisit[] | null;
  onOpen: (url: string) => void;
  onShowClosed: () => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const { tr } = useI18n();
  const open = useCallback(
    (url: string) => {
      onClose();
      onOpen(url);
    },
    [onClose, onOpen]
  );
  const renderEntry = useCallback(
    ({ item }: ListRenderItemInfo<HistoryEntry>) => (
      <HistoryRow entry={item} onOpen={open} />
    ),
    [open]
  );
  const syncedHeader =
    syncedVisits && syncedVisits.length > 0 ? (
      <SyncedHistorySection visits={syncedVisits} onOpen={open} />
    ) : null;
  return (
    <DialogCard variant="dialog" className="max-w-[560px]">
      <DialogHeader
        title={<Text className={cn(dialogControls.title, "flex-1")}>{tr("dialog.history")}</Text>}
        closeLabel={tr("dialog.closeHistory")}
        onClose={onClose}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr("dialog.clearHistory")}
          className="min-h-[36px] px-xl rounded-control bg-sunken border border-hairline items-center justify-center active:opacity-pressed"
          onPress={onClear}
        >
          <Text className="text-ink text-body font-semibold">{tr("common.clear")}</Text>
        </Pressable>
      </DialogHeader>
      <FlatList
        className={dialogClasses.historyList}
        data={entries}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={12}
        windowSize={5}
        maxToRenderPerBatch={12}
        keyExtractor={historyKey}
        ListHeaderComponent={
          <>
            <Pressable
              accessibilityRole="button"
              className={cn(dialogClasses.historyRow, "focus:bg-sunken")}
              onPress={onShowClosed}
            >
              <ChromeIcon name="history" size={16} />
              <Text className={cn(dialogControls.rowTitle, "flex-1")}>{tr("closedTabs.title")}</Text>
              <ChromeIcon name="chevronRight" size={16} />
            </Pressable>
            {syncedHeader}
          </>
        }
        ListEmptyComponent={
          <Text className={dialogControls.emptyState}>{tr("dialog.noHistory")}</Text>
        }
        renderItem={renderEntry}
      />
    </DialogCard>
  );
}
