import { cleanup, computed, effect, keyboardFrame, signal, type Accessor } from "nsh";
import { onHostEvent } from "@/shared/platform/lib/nshHost";
import { nshPlatform } from "@/shared/platform/lib/nshPlatform";

export interface InputViewport {
  keyboardVisible: boolean;
  insetBottom: number;
}

export function createInputViewport(scope: Accessor<string>) {
  const hostInset = signal<InputViewport>({ keyboardVisible: false, insetBottom: 0 });

  effect(() => {
    const activeScope = scope();
    let disposed = false;
    void nshPlatform
      .getInputViewport?.(activeScope)
      .then((raw) => {
        if (disposed || !raw) return;
        const parsed = JSON.parse(raw) as Partial<InputViewport>;
        hostInset.set({
          keyboardVisible: Boolean(parsed.keyboardVisible),
          insetBottom:
            typeof parsed.insetBottom === "number" && Number.isFinite(parsed.insetBottom)
              ? Math.max(0, parsed.insetBottom)
              : 0,
        });
      })
      .catch(() => undefined);

    const sub = onHostEvent<{
      scope?: string;
      keyboardVisible?: boolean;
      insetBottom?: number;
    }>("BrowserInputViewportChanged", (event) => {
      if (!event || (event.scope && event.scope !== activeScope)) return;
      hostInset.set({
        keyboardVisible: Boolean(event.keyboardVisible),
        insetBottom:
          typeof event.insetBottom === "number" && Number.isFinite(event.insetBottom)
            ? Math.max(0, event.insetBottom)
            : 0,
      });
    });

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
    };
  });

  return viewport;
}
