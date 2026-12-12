import type { Tab } from "@/shared/core/types";
import { activatableTabs } from "./sidebarModel";
import { paneIds, type SplitLayout } from "./splitLayout";
import { NEW_TAB_URL } from "@/domains/tabs/constants/tabDefaults";

export function detachGridPane(layout: SplitLayout, focused: string): SplitLayout | null {
  const panes = paneIds(layout);
  if (panes.length < 3 || !panes.includes(focused)) return null;
  const [first, second, ...gridTail] = panes.filter(id => id !== focused);
  return { ...layout, first, second, gridTail };
}

export function gridLayoutFor(tabs: readonly Tab[], space: string, focus: string, windowed: readonly string[]): SplitLayout | null {
  const available = activatableTabs(tabs, space).filter(tab => !windowed.includes(tab.id));
  const selected = available.find(tab => tab.id === focus);
  if (!selected) return null;
  const others = available.filter(tab => tab.id !== focus && !!tab.private === !!selected.private);
  const [second, ...rest] = [...others.filter(tab => tab.url !== NEW_TAB_URL), ...others.filter(tab => tab.url === NEW_TAB_URL)];
  return second ? { first: focus, second: second.id, orientation: "horizontal", ratio: 0.5,
    gridTail: rest.slice(0, 2).map(tab => tab.id) } : null;
}
