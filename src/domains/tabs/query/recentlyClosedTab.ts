import type { Workspace } from "@/shared/core/types";
import type { ClosedTab } from "../lib/recentlyClosedTabs";

export function selectRecentlyClosedTab(
  history: readonly ClosedTab[],
  workspaces?: readonly Pick<Workspace, "id">[]
) {
  const [last] = history;
  if (!last) return undefined;
  return {
    url: last.url,
    workspaceId: workspaces?.some(({ id }) => id === last.workspaceId)
      ? last.workspaceId
      : undefined,
  };
}
