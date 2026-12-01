import type { Tab, Workspace } from "@generated/types";
import { NEW_TAB_URL, RECENTLY_CLOSED_TAB_LIMIT } from "../constants/tabDefaults";

export type ClosedTab = { url: string; title: string; workspaceId: string };

export const closedTabKey = ({ workspaceId, url }: ClosedTab) =>
  JSON.stringify([workspaceId, url]);

function validUrl(url: string) {
  return url !== NEW_TAB_URL && /^https?:\/\/[^\s]+$/i.test(url);
}

export function toClosedTab(tab?: Tab): ClosedTab | undefined {
  if (!tab || tab.favorite || tab.pinned || tab.private || tab.panel || !validUrl(tab.url))
    return undefined;
  return { url: tab.url, title: tab.customTitle || tab.title, workspaceId: tab.workspaceId };
}

export function rememberClosedTab(entries: ClosedTab[], entry: ClosedTab): ClosedTab[] {
  const key = closedTabKey(entry);
  return [entry, ...entries.filter((row) => closedTabKey(row) !== key)]
    .slice(0, RECENTLY_CLOSED_TAB_LIMIT);
}

export function parseClosedTabs(json: string | null): ClosedTab[] {
  if (json === null) return [];
  const value: unknown = JSON.parse(json);
  if (!Array.isArray(value)) throw Error("Invalid recently closed tabs");
  const entries = new Map<string, ClosedTab>();
  for (const row of value) {
    if (!row || typeof row.url !== "string" || !validUrl(row.url) ||
        typeof row.title !== "string" || typeof row.workspaceId !== "string" ||
        !row.workspaceId || row.private) continue;
    const entry = { url: row.url, title: row.title, workspaceId: row.workspaceId };
    const key = closedTabKey(entry);
    if (!entries.has(key)) entries.set(key, entry);
    if (entries.size === RECENTLY_CLOSED_TAB_LIMIT) break;
  }
  return [...entries.values()];
}

export function groupClosedTabs(entries: ClosedTab[], workspaces: readonly Workspace[], activeId?: string) {
  const known = new Map(workspaces.map((space) => [space.id, space]));
  const groups = new Map<string | null, ClosedTab[]>();
  for (const entry of entries) {
    const id = known.has(entry.workspaceId) ? entry.workspaceId : null;
    const rows = groups.get(id);
    if (rows) rows.push(entry);
    else groups.set(id, [entry]);
  }
  return [...groups].sort(([a], [b]) => Number(b === activeId) - Number(a === activeId))
    .map(([id, rows]) => ({ id, name: id === null ? undefined : known.get(id)?.name, rows }));
}
