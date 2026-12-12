import { cleanup, effect, signal, type Accessor } from "nsh";
import { onHostEvent } from "@/shared/platform/lib/nshHost";
import { nshPlatform } from "@/shared/platform/lib/nshPlatform";

export interface PictureInPictureState {
  supported: boolean;
  allowed: boolean;
  active: boolean;
  transitioning: boolean;
  autoEnterEnabled: boolean;
  tabId: string | null;
  reason?: string;
}

export interface ExternalPictureInPictureState {
  supported: boolean;
  active: boolean;
  tabId: string | null;
  returnToken?: number;
}

export function createPictureInPicture(options: {
  autoEnabled: Accessor<boolean>;
  targetTabId: Accessor<string | null>;
  visibleTabIds: Accessor<readonly string[]>;
  blocked: Accessor<boolean>;
}) {
  const state = signal<PictureInPictureState>({
    supported: false,
    allowed: false,
    active: false,
    transitioning: false,
    autoEnterEnabled: false,
    tabId: null,
  });

  const external = signal<ExternalPictureInPictureState>({
    supported: false,
    active: false,
    tabId: null,
  });

  effect(() => {
    nshPlatform.configurePictureInPicture?.(
      options.autoEnabled(),
      options.targetTabId(),
      options.blocked()
    );
  });

  effect(() => {
    nshPlatform.configureExternalPictureInPicture?.(
      options.autoEnabled(),
      JSON.stringify(options.visibleTabIds()),
      options.blocked()
    );
  });

  effect(() => {
    let active = true;
    void nshPlatform
      .getPictureInPictureState?.()
      .then((raw) => {
        if (!active || !raw) return;
        const parsed = JSON.parse(raw) as Partial<PictureInPictureState>;
        state.set({
          supported: Boolean(parsed.supported),
          allowed: Boolean(parsed.allowed),
          active: Boolean(parsed.active),
          transitioning: Boolean(parsed.transitioning),
          autoEnterEnabled: Boolean(parsed.autoEnterEnabled),
          tabId: parsed.tabId ?? null,
          reason: parsed.reason,
        });
      })
      .catch(() => undefined);

    void nshPlatform
      .getExternalPictureInPictureState?.()
      .then((raw) => {
        if (!active || !raw) return;
        const parsed = JSON.parse(raw) as Partial<ExternalPictureInPictureState>;
        external.set({
          supported: Boolean(parsed.supported),
          active: Boolean(parsed.active),
          tabId: parsed.tabId ?? null,
          returnToken: parsed.returnToken,
        });
      })
      .catch(() => undefined);

    const subs = [
      onHostEvent<Partial<PictureInPictureState>>("BrowserPictureInPicture", (ev) => {
        if (!ev) return;
        state.set({
          supported: Boolean(ev.supported),
          allowed: Boolean(ev.allowed),
          active: Boolean(ev.active),
          transitioning: Boolean(ev.transitioning),
          autoEnterEnabled: Boolean(ev.autoEnterEnabled),
          tabId: ev.tabId ?? null,
          reason: ev.reason,
        });
      }),
      onHostEvent<Partial<ExternalPictureInPictureState>>(
        "BrowserExternalPictureInPicture",
        (ev) => {
          if (!ev) return;
          external.set({
            supported: Boolean(ev.supported),
            active: Boolean(ev.active),
            tabId: ev.tabId ?? null,
            returnToken: ev.returnToken,
          });
          if (typeof ev.returnToken === "number" && !ev.active) {
            nshPlatform.acknowledgeExternalPictureInPictureReturn?.(ev.returnToken);
          }
        }
      ),
    ];

    cleanup(() => {
      active = false;
      for (const s of subs) s.remove();
    });
  });

  return {
    state,
    external,
    enter: () => nshPlatform.enterPictureInPicture?.() ?? Promise.resolve("unsupported"),
    openSettings: () => nshPlatform.openPictureInPictureSettings?.() ?? Promise.resolve(),
  };
}
