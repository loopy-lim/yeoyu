import { nativeComponent, type NativeComponentRef } from "nsh";

export type Navigation = Readonly<{
  tabId: string;
  url: string;
  title: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  fullscreen?: boolean;
  navigationSequence?: number;
}>;

export interface BrowserSurfaceProps {
  tabId: string;
  initialUrl: string;
  active?: boolean;
  pullToRefreshDisabled?: boolean;
  canEdgeBack?: boolean;
  canEdgeForward?: boolean;
  edgeSwipeDisabled?: boolean;
  refreshAccentColor?: string;
  refreshSurfaceColor?: string;
}

export interface BrowserSurfaceEvents {
  navigation: Navigation;
  focused: Readonly<{ tabId: string }>;
  refresh: Readonly<{ tabId: string }>;
  edgeNavigate: Readonly<{ tabId: string; direction: string }>;
}

export const BrowserSurface = nativeComponent<
  BrowserSurfaceProps,
  BrowserSurfaceEvents
>("yeoyu.browserSurface", {
  props: [
    "tabId",
    "initialUrl",
    "active",
    "pullToRefreshDisabled",
    "canEdgeBack",
    "canEdgeForward",
    "edgeSwipeDisabled",
    "refreshAccentColor",
    "refreshSurfaceColor",
  ],
  events: ["navigation", "focused", "refresh", "edgeNavigate"],
});

export type BrowserSurfaceRef = NativeComponentRef;

export const BrowserSurfaceCommands = {
  loadUrl(ref: BrowserSurfaceRef | null | undefined, url: string) {
    ref?.command("loadUrl", { url });
  },
  goBack(ref: BrowserSurfaceRef | null | undefined) {
    ref?.command("goBack");
  },
  goForward(ref: BrowserSurfaceRef | null | undefined) {
    ref?.command("goForward");
  },
  reload(ref: BrowserSurfaceRef | null | undefined) {
    ref?.command("reload");
  },
  stop(ref: BrowserSurfaceRef | null | undefined) {
    ref?.command("stop");
  },
  focusContent(ref: BrowserSurfaceRef | null | undefined) {
    ref?.command("focusContent");
  },
};
