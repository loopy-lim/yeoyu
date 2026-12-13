import type { SplitGroup } from "@/shared/core/types";
import type { SplitLayout } from "./splitLayout";

export async function restoreSavedSplit(group: SplitGroup, create: (url: string, workspace?: string) => Promise<{ activeTabId?: string | null }>,
  activate: (first: string, ids: string[]) => Promise<unknown>): Promise<SplitLayout> {
  const ids: string[] = [];
  for (const url of [group.firstUrl, group.secondUrl, ...(group.extraPanes ?? []).map(pane => pane.url)]) {
    const { activeTabId } = await create(url, group.workspaceId);
    if (!activeTabId) throw Error("created tab is missing");
    ids.push(activeTabId);
  }
  const [first, second, ...gridTail] = ids;
  await activate(first, ids);
  return { first, second, gridTail, orientation: group.orientation === "vertical" ? "vertical" : "horizontal",
    ratio: group.ratioMilli / 1000, crossRatio: (group.crossRatioMilli ?? 500) / 1000 };
}
