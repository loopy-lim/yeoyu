import type { Tab } from "@/shared/core/types";
import { NEW_TAB_URL, RECENTLY_CLOSED_TAB_LIMIT } from "../constants/tabDefaults";

export type ClosedTab = { url: string; title: string; workspaceId: string };

export function rememberClosedTab(history: ClosedTab[], tab?: Tab): ClosedTab[] {
  if (!tab || tab.favorite || tab.pinned || tab.private || tab.url === NEW_TAB_URL)
    return history;
  return [
    { url: tab.url, title: tab.title, workspaceId: tab.workspaceId },
    ...history.filter((entry) => entry.url !== tab.url),
  ].slice(0, RECENTLY_CLOSED_TAB_LIMIT);
}
