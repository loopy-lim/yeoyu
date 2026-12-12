import { useEffect, useReducer, useState } from "react";
import { AppState } from "react-native";
import { defaultUiPreferences, loadUiPreferences, reduceUiPreferences } from "@/domains/settings/lib/uiPreferences";
import { platform } from "@/shared/platform/lib/platform";
import type { Snapshot } from "@generated/types";

export function useBrowserPreferences(showExternalTab: (id: string | null, overlay: string | null, returnToTabId?: string) => void) {
  const [ui, updateUi] = useReducer(reduceUiPreferences, defaultUiPreferences);
  const [uiHydrated, setUiHydrated] = useState(false);
  const [readFailed, setReadFailed] = useState(false);

  useEffect(() => {
    let phase: "reading" | "retryQueued" | "failed" | "closed";
    const read = platform.readUiPreferences?.bind(platform);
    const restore = () => {
      phase = "reading";
      void loadUiPreferences(read).then(
        preferences => {
          if (phase === "closed") return;
          phase = "closed";
          subscription.remove();
          updateUi({ type: "restore", preferences });
          setReadFailed(false);
          setUiHydrated(true);
        },
        () => {
          if (phase === "closed") return;
          if (phase === "retryQueued") return restore();
          phase = "failed";
          setReadFailed(true);
        }
      );
    };
    const subscription = AppState.addEventListener("change", state => {
      if (state !== "active") return;
      if (phase === "failed") restore();
      else if (phase === "reading") phase = "retryQueued";
    });
    restore();
    return () => {
      phase = "closed";
      subscription.remove();
    };
  }, []);

  const externalLinks = {
    externalLinksReady: uiHydrated,
    onExternalTab(snapshot: Snapshot, routed: boolean, returnToTabId?: string) {
      const id = snapshot.activeTabId ?? null;
      const overlay = !routed && ui.externalLinksInLittleArc ? id : null;
      showExternalTab(id, overlay, returnToTabId);
      updateUi({ type: "setLittleArcActiveTab", id: overlay });
    },
  };
  return { ui, updateUi, uiHydrated, readFailed, setReadFailed, externalLinks };
}
