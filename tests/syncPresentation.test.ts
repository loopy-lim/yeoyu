import { expect, test } from "bun:test";
import type { SyncedDeviceTabs } from "@/domains/sync/lib/model";
import {
  selectQuickOpenSyncedDevices,
  selectSyncedHistoryDialogRows,
} from "@/domains/sync/query/syncPresentation";

function device(name: string, count: number): SyncedDeviceTabs {
  return {
    clientId: name,
    clientName: name,
    modifiedSeconds: 1,
    tabs: Array.from({ length: count }, (_, index) => ({
      title: `${name}-${index}`,
      url: `https://${name}.test/${index}`,
      urlHistory: [],
      lastUsedMs: count - index,
    })),
  };
}

test("quick open caps each device independently without changing the sidebar's input", () => {
  expect(selectQuickOpenSyncedDevices(null)).toBeNull();
  const devices = [device("desktop", 7), device("phone", 2)];
  const quickOpen = selectQuickOpenSyncedDevices(devices);
  expect(quickOpen?.map(({ clientId, tabs }) => [clientId, tabs.length])).toEqual([
    ["desktop", 5], ["phone", 2],
  ]);
  expect(quickOpen?.[0]?.tabs).toEqual(devices[0]?.tabs.slice(0, 5));
  expect(devices[0]?.tabs).toHaveLength(7);
});

test("history shows the first 20 synced visits and preserves the no-data distinction", () => {
  expect(selectSyncedHistoryDialogRows(null)).toBeNull();
  expect(selectSyncedHistoryDialogRows([])).toEqual([]);
  const history = Array.from({ length: 24 }, (_, index) => ({
    id: String(index), url: `https://history.test/${index}`, title: `Visit ${index}`, visitedAtMs: 24 - index,
  }));
  expect(selectSyncedHistoryDialogRows(history)).toEqual(history.slice(0, 20));
  expect(history).toHaveLength(24);
});
