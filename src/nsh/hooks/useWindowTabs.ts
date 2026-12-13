import { cleanup, effect, signal } from "nsh";
import { onHostEvent } from "@/shared/platform/lib/nshHost";
import { nshPlatform } from "@/shared/platform/lib/nshPlatform";

function parseTabIds(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === "string" && item.length > 0)
      : [];
  } catch {
    return [];
  }
}

export function createWindowTabs() {
  const tabIds = signal<string[]>([]);

  effect(() => {
    let active = true;
    void nshPlatform
      .windowTabs?.()
      .then((raw) => {
        if (active) tabIds.set(parseTabIds(raw));
      })
      .catch(() => undefined);

    const sub = onHostEvent<{ tabIds?: string }>("BrowserWindowTabsChanged", (ev) => {
      tabIds.set(parseTabIds(ev?.tabIds));
    });

    cleanup(() => {
      active = false;
      sub.remove();
    });
  });

  return tabIds;
}
