import type { Tab } from "@/shared/core/types";

export const archivePeriods = [0, 1, 7, 30] as const;
export type ArchiveDays = typeof archivePeriods[number];
export type TabView = "grid" | "list";

export function tracksInactivity(tab: Tab) {
  return !tab.private && !tab.pinned && !tab.favorite && !tab.panel && !tab.bookmarkId && !tab.suspended;
}

export function partitionTabs(
  tabs: readonly Tab[], days: ArchiveDays, now: number,
  protectedIds: ReadonlySet<string | null | undefined>,
  sites: readonly { origin: string; keepAlive?: boolean }[],
) {
  if (!days) return { open: tabs, archived: [] };
  const cutoff = now - days * 86_400_000;
  const keep = new Set(sites.filter(site => site.keepAlive).map(site => site.origin));
  const archived: Tab[] = [];
  const open = tabs.filter(tab => {
    if (!tracksInactivity(tab) || protectedIds.has(tab.id)) return true;
    const lastUse = Number(tab.updatedAt);
    if (!Number.isSafeInteger(lastUse) || lastUse <= 0 || lastUse > cutoff) return true;
    try {
      const url = new URL(tab.url);
      if ((url.protocol !== "https:" && url.protocol !== "http:") || keep.has(url.origin)) return true;
    } catch {
      return true;
    }
    archived.push(tab);
    return false;
  });
  return { open, archived };
}
