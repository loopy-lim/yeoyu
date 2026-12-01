import {
  QUICK_OPEN_SYNCED_TABS_PER_DEVICE,
  SYNCED_HISTORY_DIALOG_ROWS,
} from "../constants/syncPresentation";
import type { SyncedDeviceTabs, SyncedHistoryVisit } from "../lib/model";

export function selectQuickOpenSyncedDevices(tabs: readonly SyncedDeviceTabs[] | null) {
  return tabs?.map((device) => ({
    ...device,
    tabs: device.tabs.slice(0, QUICK_OPEN_SYNCED_TABS_PER_DEVICE),
  })) ?? null;
}

export function selectSyncedHistoryDialogRows(history: readonly SyncedHistoryVisit[] | null) {
  return history?.slice(0, SYNCED_HISTORY_DIALOG_ROWS) ?? null;
}
