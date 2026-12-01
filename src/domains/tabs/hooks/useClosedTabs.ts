import { useRef } from "react";
import type { Tab, Workspace } from "@generated/types";
import { rememberClosedTab, type ClosedTab } from "../lib/recentlyClosedTabs";
import { selectRecentlyClosedTab } from "../query/recentlyClosedTab";

export function useClosedTabs(workspaces?: readonly Pick<Workspace, "id">[]) {
  const history = useRef<ClosedTab[]>([]);
  return {
    remember(tab?: Tab) {
      history.current = rememberClosedTab(history.current, tab);
    },
    take() {
      const tab = selectRecentlyClosedTab(history.current, workspaces);
      if (tab) history.current = history.current.slice(1);
      return tab;
    },
  };
}
