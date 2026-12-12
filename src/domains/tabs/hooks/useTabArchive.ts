import { useEffect, useMemo, useState } from "react";
import { AppState } from "react-native";
import type { Snapshot } from "@generated/types";
import type { BrowserToolsConfig } from "@/app/lib/browserWorkflows";
import type { SplitLayout } from "@/domains/workspaces/lib/splitLayout";
import { partitionTabs, type ArchiveDays } from "../lib/tabArchive";

export function useTabArchive({ state, days, config, split, windowed, playing, selected, target, preview }: {
  state: Snapshot | null;
  days: ArchiveDays;
  config: BrowserToolsConfig | null;
  split: SplitLayout | null;
  windowed: readonly string[];
  playing: readonly string[];
  selected: ReadonlySet<string>;
  target?: string;
  preview?: string;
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
  return useMemo(() => partitionTabs(state?.tabs ?? [], config ? days : 0, clock, new Set([
    state?.activeTabId, target, preview, split?.first, split?.second,
    ...(split?.gridTail ?? []), ...windowed, ...playing, ...selected,
  ]), config?.sites ?? []), [state?.tabs, state?.activeTabId, days, clock, config, target, preview, split, windowed, playing, selected]);
}
