import type { Tab } from "@/shared/core/types";
import { gridPaneStyle, percent } from "@/domains/workspaces/lib/gridGeometry";
import { paneIds, type SplitLayout } from "@/domains/workspaces/lib/splitLayout";

export function splitSource(tabs: readonly Tab[], id: string) {
  return tabs.find(tab => tab.id === id && !tab.suspended && !tab.panel);
}

export function compatiblePanes(tabs: readonly Tab[], layout: SplitLayout) {
  const first = splitSource(tabs, layout.first);
  const ids = paneIds(layout);
  return !!first && new Set(ids).size === ids.length && ids.every(id => {
    const tab = splitSource(tabs, id);
    return tab && !!tab.private === !!first.private;
  });
}

export function paneStyle(layout: SplitLayout | null, index: number) {
  if (!layout) return { flex: 1 };
  if (layout.gridTail?.length) return gridPaneStyle(layout, index);
  const span = percent(index === 0 ? layout.ratio : 1 - layout.ratio);
  return layout.orientation === "horizontal" ? { width: span } : { height: span };
}
