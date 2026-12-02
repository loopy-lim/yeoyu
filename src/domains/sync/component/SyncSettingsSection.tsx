import React from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { cn } from "@/shared/ui/lib/cn";
import { useI18n } from "@/shared/i18n/component/i18nContext";
import { SettingsGroup, SettingsGroupRow, settingsClasses } from "@/domains/settings/component/kit";
import type { OptionalEngine } from "../lib/optionalUploads";
import type { SyncStoreState } from "@/domains/sync/lib/syncStore";

function formatLastSync(atMs: number | null): string {
  if (atMs === null) return "";
  const seconds = Math.max(1, Math.round((Date.now() - atMs) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

/**
 * Firefox Sync settings panel. Presentation only: the connection lifecycle
 * lives in the injected callbacks App wires to the sync store. States follow
 * §3: 미연결 → 연결 중 → 연결됨/동기화 중 → 오류.
 */
export function SyncSettingsSection({
  state,
  platformAvailable,
  onConnect,
  onCancelConnect,
  onSyncNow,
  onDisconnect,
}: {
  state: SyncStoreState;
  /** False on hosts without the native sync bridge (httpRequest etc.). */
  platformAvailable: boolean;
  onConnect: () => void;
  onCancelConnect: () => void;
  onSyncNow: (engine?: OptionalEngine) => void;
  onDisconnect: () => void;
}) {
  const { language, tr } = useI18n();
  const korean = language === "ko";
  const options = [
    { engine: "history", label: korean ? "방문 기록 보내기" : "Send browsing history",
      detail: korean ? "최근 일반 방문 기록 최대 100개의 주소, 제목, 방문 시간을 이번 한 번만 계정에 보냅니다." : "Send URLs, titles and visit times from up to 100 recent non-private history entries to this account once." },
    { engine: "spaces", label: korean ? "스페이스 이름 보내기" : "Send Space names",
      detail: korean ? "이번 한 번, 기본 스페이스를 제외한 로컬 스페이스의 이름과 새 동기화 ID로 Zen에 빈 스페이스를 만들고, 연결된 스페이스의 이름 변경도 보냅니다. 탭, URL, 레이아웃은 보내지 않습니다." : "This time only: create empty Zen Spaces for unlinked local Spaces (except the default) using their names and new sync IDs. Also send renames of linked Spaces. No local tabs, URLs or layout are sent." },
  ] as const;
  const disabled = !platformAvailable || state.connection === "connecting";

  const disconnectWithConfirm = () =>
    Alert.alert(
      tr("sync.disconnectTitle"),
      tr("sync.disconnectConfirm"),
      [
        { text: tr("common.cancel"), style: "cancel" },
        { text: tr("sync.disconnectAction"), style: "destructive", onPress: onDisconnect },
      ]
    );

  if (!platformAvailable) {
    return (
      <SettingsGroup first heading={tr("sync.title")}>
        <SettingsGroupRow last>
          <View className="flex-1 min-w-0 gap-xs">
            <Text className={settingsClasses.rowTitle}>{tr("sync.title")}</Text>
            <Text className={settingsClasses.rowDetail}>
              {tr("sync.unavailable")}
            </Text>
          </View>
        </SettingsGroupRow>
      </SettingsGroup>
    );
  }

  if (state.connection === "disconnected") {
    return (
      <SettingsGroup first heading={tr("sync.title")}>
        <SettingsGroupRow last>
          <View className="flex-1 min-w-0 gap-xs">
            <Text className={settingsClasses.rowTitle}>{tr("sync.title")}</Text>
            <Text className={settingsClasses.rowDetail}>
              {tr("sync.connectDetail")}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr("sync.connect")}
            accessibilityState={{ disabled }}
            disabled={disabled}
            className={cn(settingsClasses.action, settingsClasses.chipSelected, "px-xxxl")}
            onPress={onConnect}
          >
            <Text className="text-ink text-input-plus font-semibold text-center">
              {tr("sync.connect")}
            </Text>
          </Pressable>
        </SettingsGroupRow>
      </SettingsGroup>
    );
  }

  if (state.connection === "connecting") {
    return (
      <SettingsGroup first heading={tr("sync.title")}>
        <SettingsGroupRow last>
          <View className="flex-1 min-w-0 gap-xs">
            <Text className={settingsClasses.rowTitle}>
              {tr("sync.connectingTitle")}
            </Text>
            <Text className={settingsClasses.rowDetail}>
              {tr("sync.connectingDetail")}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr("common.cancel")}
            className={settingsClasses.chip}
            onPress={onCancelConnect}
          >
            <Text className="text-ink text-input-plus font-medium text-center">
              {tr("common.cancel")}
            </Text>
          </Pressable>
        </SettingsGroupRow>
      </SettingsGroup>
    );
  }

  // Connected: identity, last sync, manual sync, error line, disconnect.
  const errorText =
    state.lastResult && state.lastResult.kind !== "ok"
      ? tr(`sync.error.${state.lastResult.kind}`)
      : null;
  const backoffText =
    state.lastResult &&
    state.lastResult.kind !== "ok" &&
    state.lastResult.retryAfterSeconds !== null
      ? tr("sync.error.backoff", {
          seconds: Math.max(1, Math.round(state.lastResult.retryAfterSeconds)),
        })
      : null;

  const pendingUploads = state.pendingUploads;
  const okCounts =
    state.lastResult && state.lastResult.kind === "ok" ? state.lastResult : null;
  const received = okCounts?.received ?? 0;
  const uploaded = okCounts?.uploaded ?? 0;
  const resultSummary =
    state.lastSyncAtMs !== null && (received > 0 || uploaded > 0)
      ? tr("sync.resultSummary", { received, uploaded })
      : null;
  const lastSyncText =
    state.lastSyncAtMs === null
      ? tr("sync.neverSynced")
      : [
          tr("sync.lastSynced", { age: formatLastSync(state.lastSyncAtMs) }),
          resultSummary,
        ]
          .filter((part): part is string => part !== null)
          .join(" · ");
  const syncingText =
    pendingUploads > 0
      ? `${tr("sync.syncing")} · ${tr("sync.uploading", { count: pendingUploads })}`
      : tr("sync.syncing");

  return (
    <SettingsGroup first heading={tr("sync.title")}>
      <SettingsGroupRow>
        <View className="flex-1 min-w-0 gap-xs">
          <Text className={settingsClasses.rowTitle} numberOfLines={1}>
            {state.email ?? tr("sync.accountFallback")}
          </Text>
          <Text className={settingsClasses.rowDetail}>{lastSyncText}</Text>
        </View>
      </SettingsGroupRow>
      {!!errorText && (
        <SettingsGroupRow className="bg-error-bg">
          <Text className="flex-1 text-input-plus text-error-ink leading-[21px]">
            {backoffText ? `${errorText} ${backoffText}` : errorText}
          </Text>
        </SettingsGroupRow>
      )}
      {options.map(({ engine, label, detail }) => (
        <SettingsGroupRow key={engine}>
          <Pressable accessibilityRole="button" disabled={state.syncing} accessibilityState={{ disabled: state.syncing }}
            className={settingsClasses.actionSecondary}
            onPress={() => Alert.alert(label, detail, [
              { text: tr("common.cancel"), style: "cancel" },
              { text: korean ? "한 번 보내기" : "Send once", onPress: () => onSyncNow(engine) },
            ])}>
            <Text className={settingsClasses.rowTitle}>{label}</Text>
          </Pressable>
        </SettingsGroupRow>
      ))}
      <SettingsGroupRow last>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr("sync.syncNow")}
          accessibilityState={{ disabled: state.syncing }}
          disabled={state.syncing}
          className={cn(
            settingsClasses.action,
            settingsClasses.chipSelected,
            "flex-1 items-center"
          )}
          onPress={() => onSyncNow()}
        >
          <Text className="text-ink text-input-plus font-semibold text-center">
            {state.syncing ? syncingText : tr("sync.syncNow")}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr("sync.disconnectAction")}
          accessibilityState={{ disabled: state.syncing }}
          disabled={state.syncing}
          className={cn(settingsClasses.actionSecondary, "flex-1 items-center")}
          onPress={disconnectWithConfirm}
        >
          <Text className="text-ink text-input-plus font-medium text-center">
            {tr("sync.disconnectAction")}
          </Text>
        </Pressable>
      </SettingsGroupRow>
    </SettingsGroup>
  );
}
