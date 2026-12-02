import type { Tab } from "@generated/types";
import { activatableTabs } from "./sidebarModel";
import type { SplitLayout } from "./splitLayout";
import { NEW_TAB_URL } from "@/domains/tabs/constants/tabDefaults";

export function gridLayoutFor(tabs: readonly Tab[], space: string, focus: string, windowed: readonly string[]): SplitLayout | null {
  const available = activatableTabs(tabs, space).filter(tab => !windowed.includes(tab.id));
  const selected = available.find(tab => tab.id === focus);
  if (!selected) return null;
  const others = available.filter(tab => tab.id !== focus && !!tab.private === !!selected.private);
  const [second, ...rest] = [...others.filter(tab => tab.url !== NEW_TAB_URL), ...others.filter(tab => tab.url === NEW_TAB_URL)];
  return second ? { first: focus, second: second.id, orientation: "horizontal", ratio: 0.5,
    gridTail: rest.slice(0, 2).map(tab => tab.id) } : null;
}
