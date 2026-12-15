import { mount } from "nsh";
import { Window } from "nsh/desktop";
import { YeoyuWindow } from "@/nsh/components/YeoyuWindow";
import { YeoyuApp } from "@/nsh/YeoyuApp";
import { getHostParams } from "@/shared/platform/lib/nshHost";

function Root() {
  const params = getHostParams();
  if (params.root === "window" && params.windowId) {
    return (
      <YeoyuWindow
        windowId={params.windowId}
        initialTabId={params.initialTabId ?? null}
      />
    );
  }
  return <YeoyuApp />;
}

mount(() => (
  <Window id="main" title="Yeoyu" defaultSize={{ width: 1200, height: 800 }} restoreBounds>
    <Root />
  </Window>
));
