import { colorScheme, computed, effect, locale, signal, type Accessor } from "nsh";
import { resolveLanguage, type AppLanguage } from "@/shared/i18n/lib/i18n";
import {
  defaultUiPreferences,
  loadUiPreferences,
  reduceUiPreferences,
  resolveColorMode,
  saveUiPreferences,
  type UiPreferenceAction,
  type UiPreferences,
} from "@/domains/settings/lib/uiPreferences";
import { deriveReaderStyle } from "@/domains/navigation/lib/readerMode";
import { resolveTheme, type Theme } from "@/shared/ui/constants/theme";
import { nshPlatform } from "@/shared/platform/lib/nshPlatform";
import type { Snapshot } from "@/shared/core/types";

export type PreferenceSaveStatus = "idle" | "saving" | "saved" | "error";

export function createBrowserPreferences(options: {
  snapshot: Accessor<Snapshot | null>;
  textScale: Accessor<number>;
  onError?: (message: string) => void;
}) {
  const ui = signal<UiPreferences>(defaultUiPreferences);
  const hydrated = signal(false);
  const deviceLanguage = signal<string>(locale() || "en");
  const saveStatus = signal<PreferenceSaveStatus>("idle");
  let lastPending: UiPreferences | null = null;
  let saveChain: Promise<void> = Promise.resolve();

  const persist = (next: UiPreferences): Promise<void> => {
    lastPending = next;
    saveStatus.set("saving");
    saveChain = saveChain
      .then(() => saveUiPreferences(nshPlatform.saveUiPreferences, next))
      .then(() => {
        if (lastPending === next) saveStatus.set("saved");
      })
      .catch((error) => {
        saveStatus.set("error");
        options.onError?.(
          error instanceof Error ? error.message : String(error)
        );
      });
    return saveChain;
  };

  // Hydrate once on startup.
  effect(() => {
    let active = true;
    void nshPlatform
      .getDeviceLanguage?.()
      .then((tag) => {
        if (active && tag) deviceLanguage.set(tag);
      })
      .catch(() => undefined);

    void loadUiPreferences(nshPlatform.readUiPreferences)
      .then((loaded) => {
        if (!active) return;
        ui.set(loaded);
        hydrated.set(true);
      })
      .catch(() => {
        if (active) hydrated.set(true);
      });

    return () => {
      active = false;
    };
  });

  const dispatch = (action: UiPreferenceAction) => {
    const next = reduceUiPreferences(ui(), action);
    ui.set(next);
    if (hydrated()) {
      void persist(next);
    }
    return next;
  };

  const retrySave = () => {
    if (lastPending) void persist(lastPending);
  };

  const language = computed<AppLanguage>(() =>
    resolveLanguage(ui().language ?? "system", deviceLanguage())
  );

  const resolvedMode = computed<"light" | "dark">(() =>
    resolveColorMode(ui().colorMode, colorScheme())
  );

  const activeWorkspace = computed(() => {
    const snap = options.snapshot();
    if (!snap) return null;
    return (
      snap.workspaces.find((ws) => ws.id === snap.activeWorkspaceId) ??
      snap.workspaces[0] ??
      null
    );
  });

  const theme = computed<Theme>(() => {
    const prefs = ui();
    const ws = activeWorkspace();
    const spaceStyle = ws ? prefs.spacePalettes?.[ws.id] : undefined;
    return resolveTheme(
      prefs,
      ws?.color ?? "",
      colorScheme(),
      spaceStyle
    );
  });

  // Sync language, appearance, fullscreen, boosts, and reader style to Android host.
  effect(() => {
    const pref = ui().language ?? "system";
    nshPlatform.setAppLanguage?.(pref);
  });

  effect(() => {
    const prefs = ui();
    const resolved = resolvedMode();
    const t = theme();
    void nshPlatform
      .setAppearance?.(prefs.colorMode ?? "system", resolved, t.chrome)
      .catch(() => undefined);
  });

  effect(() => {
    if (!hydrated()) return;
    nshPlatform.setFullscreen(ui().fullscreen);
  });

  effect(() => {
    const enabledBoosts = ui().boosts.filter((b) => b.enabled !== false);
    nshPlatform.setBoosts(JSON.stringify(enabledBoosts));
  });

  effect(() => {
    const style = deriveReaderStyle(theme(), options.textScale());
    nshPlatform.configureReaderStyle?.(JSON.stringify(style));
  });

  return {
    ui,
    hydrated,
    language,
    resolvedMode,
    theme,
    saveStatus,
    update: dispatch,
    persist,
    retrySave,
  };
}
