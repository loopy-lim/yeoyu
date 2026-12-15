import { WebView, windowSize, type WebViewNavigation } from "nsh";
import { Window } from "nsh/desktop";
import { loginCode } from "@/domains/sync/lib/desktopTransport";

export function openFirefoxLogin(url: string, state: string, complete: (code: string | null) => void) {
  let finished = false;
  const finish = (code: string | null) => {
    if (finished) return;
    finished = true;
    complete(code);
  };
  const id = "firefox-login";
  const close = () => Window.get(id)?.close();
  const navigate = (event: WebViewNavigation) => {
    const code = loginCode(event.url, state);
    if (!code || finished) return;
    finish(code);
    close();
  };
  const login = Window.open(() => (
    <WebView testID="firefox-login-page" incognito src={url} allowNavigation={["accounts.firefox.com"]}
      style={Window.get(id)?.state()?.contentBounds.size ?? windowSize()}
      onLoadStart={navigate} onLoad={navigate} onNavigationStateChange={navigate} />
  ), { id, title: "Firefox Sync · accounts.firefox.com", defaultSize: { width: 600, height: 760 } });
  login.on("close", () => finish(null));
  return close;
}
