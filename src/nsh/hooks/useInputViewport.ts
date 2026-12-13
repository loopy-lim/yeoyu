import { cleanup, computed, effect, keyboardFrame, signal, type Accessor } from "nsh";
import { onHostEvent } from "@/shared/platform/lib/nshHost";
import { nshPlatform } from "@/shared/platform/lib/nshPlatform";

export interface InputViewport {
  keyboardVisible: boolean;
  insetBottom: number;
  visibleHeight: number;
}

interface RawInputViewportEvent {
  scope?: string;
  keyboardInset?: number;
  visibleHeight?: number;
  insetBottom?: number;
  keyboardVisible?: boolean;
}

function parseViewportPayload(raw: RawInputViewportEvent): InputViewport {
  const rawInset =
    typeof raw.keyboardInset === "number" && Number.isFinite(raw.keyboardInset)
      ? raw.keyboardInset
      : typeof raw.insetBottom === "number" && Number.isFinite(raw.insetBottom)
        ? raw.insetBottom
        : 0;
  const insetBottom = Math.max(0, rawInset);
  const visibleHeight =
    typeof raw.visibleHeight === "number" && Number.isFinite(raw.visibleHeight)
      ? Math.max(0, raw.visibleHeight)
      : 0;
  return {
    keyboardVisible: Boolean(raw.keyboardVisible) || insetBottom > 0,
    insetBottom,
    visibleHeight,
  };
}

export function createInputViewport(scope: Accessor<string>) {
  const hostInset = signal<InputViewport>({
    keyboardVisible: false,
    insetBottom: 0,
    visibleHeight: 0,
  });

  effect(() => {
    const activeScope = scope();
    let disposed = false;
    void nshPlatform
      .getInputViewport?.(activeScope)
      .then((raw) => {
        if (disposed || !raw) return;
        const parsed = JSON.parse(raw) as RawInputViewportEvent;
        hostInset.set(parseViewportPayload(parsed));
      })
      .catch(() => undefined);

    const sub = onHostEvent<RawInputViewportEvent>(
      "BrowserInputViewportChanged",
      (event) => {
        if (!event || (event.scope && event.scope !== activeScope)) return;
        hostInset.set(parseViewportPayload(event));
      }
    );

    cleanup(() => {
      disposed = true;
      sub.remove();
    });
  });

  const viewport = computed<InputViewport>(() => {
    const nativeKb = keyboardFrame();
    const kbHeight = nativeKb?.height ?? 0;
    const fromHost = hostInset();
    const insetBottom = Math.max(kbHeight, fromHost.insetBottom);
    return {
      keyboardVisible: kbHeight > 0 || fromHost.keyboardVisible,
      insetBottom,
      visibleHeight: fromHost.visibleHeight,
    };
  });

  return viewport;
}
