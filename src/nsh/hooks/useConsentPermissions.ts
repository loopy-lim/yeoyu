import { cleanup, effect, signal } from "nsh";
import {
  parseAndroidPermissionStatus,
  UNKNOWN_ANDROID_PERMISSIONS,
  type AndroidPermissionKind,
  type AndroidPermissionSnapshot,
} from "@/domains/permissions/lib/consent";
import {
  permissionKindsFromEvent,
  SitePermissions,
  type PermissionDecision,
  type SitePermission,
} from "@/domains/permissions/lib/permissions";
import type { PermissionKind } from "@/domains/settings/lib/uiPreferences";
import { onHostEvent } from "@/shared/platform/lib/nshHost";
import { nshPlatform } from "@/shared/platform/lib/nshPlatform";

export interface ActivePermissionPrompt {
  requestId: number;
  tabId: string;
  kind: string;
  origin: string;
  ephemeral: boolean;
}

export function createConsentPermissions() {
  const store = new SitePermissions({
    readSitePermissions: () => nshPlatform.readSitePermissions(),
    saveSitePermissions: (json) => nshPlatform.saveSitePermissions(json),
  });
  const rules = signal<SitePermission[]>([]);
  const androidStatus = signal<AndroidPermissionSnapshot>(UNKNOWN_ANDROID_PERMISSIONS);
  const activePrompt = signal<ActivePermissionPrompt | null>(null);
  const queue = signal<ActivePermissionPrompt[]>([]);

  const syncRulesToNative = () => {
    const list = store.all();
    rules.set(list);
    nshPlatform.setSitePermissionRules(
      JSON.stringify(
        list.map((r) => ({
          origin: r.origin,
          kind: r.kind,
          allow: r.decision === "allow",
        }))
      )
    );
  };

  const refreshAndroidStatus = async () => {
    try {
      const raw = await nshPlatform.getAndroidPermissionStatus?.();
      if (raw) androidStatus.set(parseAndroidPermissionStatus(raw));
    } catch {
      // Ignore outside Android.
    }
  };

  effect(() => {
    let active = true;
    void store
      .load()
      .then(() => {
        if (active) syncRulesToNative();
      })
      .catch(() => undefined);

    void refreshAndroidStatus();

    const subs = [
      onHostEvent<ActivePermissionPrompt>("BrowserPermissionRequest", (ev) => {
        if (!ev || typeof ev.requestId !== "number") return;
        if (!activePrompt()) {
          activePrompt.set(ev);
        } else {
          queue.update((prev) => [...prev, ev]);
        }
      }),
      onHostEvent<{ requestId?: number }>("BrowserPermissionCancelled", (ev) => {
        const id = ev?.requestId;
        if (typeof id !== "number") return;
        if (activePrompt()?.requestId === id) {
          const [next, ...rest] = queue();
          activePrompt.set(next ?? null);
          queue.set(rest);
        } else {
          queue.update((prev) => prev.filter((item) => item.requestId !== id));
        }
      }),
    ];

    cleanup(() => {
      active = false;
      for (const s of subs) s.remove();
    });
  });

  const decideSite = async (
    origin: string,
    kind: PermissionKind,
    decision: PermissionDecision
  ) => {
    await store.decide(origin, kind, decision);
    syncRulesToNative();
  };

  const decidePrompt = async (allow: boolean, remember: boolean) => {
    const prompt = activePrompt();
    if (!prompt) return;
    const [next, ...rest] = queue();
    activePrompt.set(next ?? null);
    queue.set(rest);
    nshPlatform.resolvePermission(prompt.requestId, allow, !allow && remember);
    if (remember && !prompt.ephemeral && prompt.origin) {
      const kinds = permissionKindsFromEvent(prompt.kind);
      if (kinds.length > 0) {
        await store.decideMany(prompt.origin, kinds, allow ? "allow" : "block");
        syncRulesToNative();
      }
    }
  };

  const revokeSite = async (origin: string, kind: PermissionKind) => {
    await nshPlatform.resetSitePermission?.(origin, kind);
    await store.revoke(origin, kind);
    syncRulesToNative();
  };

  const clearAllSites = async () => {
    await nshPlatform.resetSitePermission?.(null, null);
    await store.clearAll();
    syncRulesToNative();
  };

  const requestAndroid = async (kind: AndroidPermissionKind) => {
    const granted = await nshPlatform.requestAndroidPermission(kind);
    await refreshAndroidStatus();
    return granted;
  };

  const openAndroidSettings = async () => {
    await nshPlatform.openAndroidPermissionSettings?.();
  };

  return {
    rules,
    androidStatus,
    activePrompt,
    decidePrompt,
    decideSite,
    revokeSite,
    clearAllSites,
    requestAndroid,
    openAndroidSettings,
    refreshAndroidStatus,
  };
}
