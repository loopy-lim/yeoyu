import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { AppState } from "react-native";
import type { Snapshot } from "@generated/types";
import type { BrowserController } from "@/app/lib/BrowserController";
import type { BrowserToolsConfig } from "@/app/lib/browserWorkflows";
import { partitionTabs, tracksInactivity, type ArchiveDays } from "../lib/tabArchive";

export function useTabArchive({ controller, state, days, config, panes, windowed, playing, selected, target, preview, onError }: {
  controller: BrowserController;
  state: Snapshot | null;
  days: ArchiveDays;
  config: BrowserToolsConfig | null;
  panes: readonly (string | undefined)[] | null;
  windowed: readonly string[];
  playing: readonly string[];
  selected: ReadonlySet<string>;
  target?: string;
  preview?: string;
  onError(message: string): void;
}) {
  const [clock, setClock] = useState(Date.now);
  useEffect(() => {
    if (!days) return;
    const refresh = () => setClock(Date.now());
    refresh();
    const timer = setInterval(refresh, 60_000);
    const subscription = AppState.addEventListener("change", next => {
      if (next === "active") refresh();
    });
    return () => { clearInterval(timer); subscription.remove(); };
  }, [days]);
  const visible = useMemo(() => [...(panes ?? []), ...windowed].filter((id): id is string => !!id), [panes, windowed]);
  const [tracked, setTracked] = useState(() => ({ visible, pending: [] as string[][] }));
  useLayoutEffect(() => {
    if (visible.length === tracked.visible.length && visible.every((id, index) => id === tracked.visible[index])) return;
    const departed = tracked.visible.filter(id => !visible.includes(id) && id !== state?.activeTabId &&
      state?.tabs.some(tab => tab.id === id && tracksInactivity(tab)));
    setTracked({ visible, pending: departed.length ? [...tracked.pending, departed] : tracked.pending });
    if (!departed.length) return;
    void controller.tabsHidden(departed).catch(error => onError(String(error))).finally(() => {
      setTracked(current => ({ ...current, pending: current.pending.filter(batch => batch !== departed) }));
    });
  }, [controller, state, visible, tracked, onError]);
  const result = useMemo(() => partitionTabs(state?.tabs ?? [], config ? days : 0, clock, new Set([
    state?.activeTabId, target, preview, ...visible, ...tracked.visible, ...tracked.pending.flat(), ...playing, ...selected,
  ]), config?.sites ?? []), [state?.tabs, state?.activeTabId, days, clock, config, target, preview, visible, tracked, playing, selected]);
  useLayoutEffect(() => {
    controller.setTabExclusions(result.archived, windowed);
  }, [controller, result.archived, windowed]);
  useLayoutEffect(() => () => controller.setTabExclusions([], []), [controller]);
  return result;
}
