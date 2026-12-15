import { cleanup, nativeComponent, signal, Text, View, WebView, type NativeComponentRef, type NativeEventHandlers, type WebViewNavigation, type WebViewRef } from "nsh";

import { attachDesktopPage, isDesktop } from "../lib/desktopPages";
export { isDesktop };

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

const GeckoSurface = nativeComponent<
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

export type BrowserSurfaceRef = NativeComponentRef | WebViewRef;

type SurfaceProps = BrowserSurfaceProps & NativeEventHandlers<BrowserSurfaceEvents> & {
  privateTab: boolean;
  workspaceId: string | undefined;
  class?: string;
  ref?: (ref: BrowserSurfaceRef | null) => void;
};

function DesktopPage(props: SurfaceProps) {
  const initial = props.initialUrl;
  const tabId = props.tabId;
  const error = signal("");
  let detach: (() => void) | undefined;
  cleanup(() => {
    detach?.();
    props.ref?.(null);
  });
  const navigate = (event: WebViewNavigation) => {
    if (props.tabId !== tabId || !/^https?:\/\//i.test(event.url)) return;
    error.set("");
    props.onNavigation?.({ ...event, tabId });
  };
  return (
    <View class={props.class} testID={`desktop-page-${tabId}`} onFocus={() => props.onFocused?.({ tabId })}>
      <WebView class="flex-1" incognito={props.privateTab || props.workspaceId !== "workspace-1"} zoomable
        src={/^https?:\/\//i.test(initial) ? initial : undefined}
        ref={node => {
          detach?.();
          detach = attachDesktopPage(tabId, node);
          props.ref?.(node);
        }}
        onLoadStart={navigate} onNavigationStateChange={navigate} onLoad={navigate}
        onError={event => error.set(event.message)} />
      <If when={error()}><Text class="text-body text-error-ink p-2">{error()}</Text></If>
    </View>
  );
}

export function BrowserSurface(props: SurfaceProps) {
  if (!isDesktop) return (
    <GeckoSurface class={props.class} ref={node => props.ref?.(node)}
      tabId={props.tabId} initialUrl={props.initialUrl} active={props.active}
      canEdgeBack={props.canEdgeBack} canEdgeForward={props.canEdgeForward}
      pullToRefreshDisabled={props.pullToRefreshDisabled} edgeSwipeDisabled={props.edgeSwipeDisabled}
      refreshAccentColor={props.refreshAccentColor} refreshSurfaceColor={props.refreshSurfaceColor}
      onNavigation={props.onNavigation} onFocused={props.onFocused}
      onEdgeNavigate={props.onEdgeNavigate} onRefresh={props.onRefresh} />
  );
  return (
    <Each of={[`${props.tabId}:${props.workspaceId}:${props.privateTab}`]} key={id => id}>
      {() => <DesktopPage {...props} />}
    </Each>
  );
}

export const BrowserSurfaceCommands = {
  loadUrl(ref: BrowserSurfaceRef | null | undefined, url: string) {
    if (ref && "load" in ref) {
      if (/^https?:\/\//i.test(url)) ref.load({ src: url });
    } else ref?.command("loadUrl", { url });
  },
  goBack(ref: BrowserSurfaceRef | null | undefined) {
    if (ref && "goBack" in ref) ref.goBack();
    else ref?.command("goBack");
  },
  goForward(ref: BrowserSurfaceRef | null | undefined) {
    if (ref && "goForward" in ref) ref.goForward();
    else ref?.command("goForward");
  },
  reload(ref: BrowserSurfaceRef | null | undefined) {
    if (ref && "reload" in ref) ref.reload();
    else ref?.command("reload");
  },
  stop(ref: BrowserSurfaceRef | null | undefined) {
    if (ref && "stopLoading" in ref) ref.stopLoading();
    else ref?.command("stop");
  },
  focusContent(ref: BrowserSurfaceRef | null | undefined) {
    if (ref && "command" in ref) ref.command("focusContent");
    else ref?.focus();
  },
};
