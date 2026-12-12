import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const script = readFileSync(new URL("../android/app/src/main/assets/yeoyu-preview/content.js", import.meta.url), "utf8");
function page(isPrivate = false, baseTarget = "") {
  const listeners: Record<string, (event: any) => void> = {};
  const sent: unknown[] = [];
  let receive = (_policy: any) => {}, disconnect = () => {}, closes = 0;
  const peer = {
    onMessage: { addListener(fn: typeof receive) { receive = fn; } },
    onDisconnect: { addListener(fn: typeof disconnect) { disconnect = fn; } },
    disconnect() { closes++; disconnect(); }, postMessage(message: unknown) { sent.push(message); },
  };
  const window: any = { addEventListener(name: string, fn: (event: any) => void) { listeners[name] = fn; } };
  window.top = window;
  class Anchor {
    constructor(public href: string, public download: boolean) {}
    hasAttribute(name: string) { return name === "href" || (name === "download" && this.download); }
  }
  const location = new URL("https://a.example.co.uk/home");
  runInNewContext(script, { window, location, URL, HTMLAnchorElement: Anchor, document: { querySelector: () => ({ target: baseTarget }) },
    browser: { extension: { inIncognitoContext: isPrivate }, runtime: { connectNative: () => peer } } });
  const policy = (automatic: boolean, enabled = true, routes: [string, boolean][] = []) => receive({ type: "policy", enabled, automatic, routesJson: JSON.stringify(routes), site: "example.co.uk", subdomains: true });
  function click(href: string, options: Record<string, unknown> = {}, download = false) {
    let canceled = false, stopped = false;
    listeners.click?.({ isTrusted: true, cancelable: true, button: 0, ...options,
      composedPath: () => [{}, new Anchor(href, download)], preventDefault: () => { canceled = true; },
      stopImmediatePropagation: () => { stopped = true; } });
    expect(stopped).toBe(canceled);
    return canceled;
  }
  return { sent, click, policy, peer, listeners, retire: () => receive({ type: "retire" }), closes: () => closes };
}

test("navigation retirement and pagehide close the preview port once in either order", () => {
  for (const first of ["retire", "pagehide"]) {
    const p = page();
    p.policy(true);
    const hide = () => p.listeners.pagehide({ isTrusted: true });
    if (first === "retire") p.retire(); else hide();
    expect(p.closes()).toBe(1);
    expect(p.click("https://other.example/")).toBe(false);
    if (first === "retire") hide(); else p.retire();
    expect(p.closes()).toBe(1);
    p.listeners.pageshow({ isTrusted: true, persisted: true });
    expect(p.click("https://other.example/")).toBe(false);
    p.policy(true);
    expect(p.click("https://other.example/")).toBe(true);
  }
});

test("only qualified trusted activations replace the original link", () => {
  const p = page(), outside = "https://elsewhere.co.uk/path", sibling = "https://mail.example.co.uk/path";
  expect(p.click(outside, { altKey: true })).toBe(false);
  p.policy(false);
  expect(p.click(outside)).toBe(false);
  expect(p.click(sibling, { altKey: true })).toBe(true);
  p.policy(true);
  expect(p.click(sibling)).toBe(false);
  for (const opt of [{ isTrusted: false }, { cancelable: false }, { defaultPrevented: true }, { button: 1 }, { shiftKey: true }, { ctrlKey: true }, { metaKey: true }])
    expect(p.click(outside, opt)).toBe(false);
  expect(p.click(outside, { altKey: true }, true)).toBe(false);
  for (const href of ["https://a.example.co.uk/home#fragment", "blob:https://example.org/1", "mailto:user@example.org", "javascript:void(0)", "https://name:password@example.org/"])
    expect(p.click(href, { altKey: true })).toBe(false);
  expect(p.click(outside)).toBe(true);
  expect(p.sent).toEqual([
    { url: sibling, source: "https://a.example.co.uk/home", trigger: "alt" },
    { url: outside, source: "https://a.example.co.uk/home", trigger: "cross-site" },
  ]);
});

test("a routed anchor cancels its original navigation before automatic preview", () => {
  const p = page();
  p.policy(false, true, [["local.example.com", false], ["*.example.com", true]]);
  for (const href of ["https://example.com/", "https://local.example.com/", "https://notexample.com/", "https://name@a.example.com/"])
    expect(p.click(href)).toBe(false);
  for (const target of ["named-frame", "_blank", "_parent", "_top"]) {
    const frame = page(false, target);
    frame.policy(false, true, [["*.example.com", true]]);
    expect(frame.click("https://a.example.com/link")).toBe(false);
  }
  p.policy(true, true, [["*.example.com", true]]);
  expect(p.click("https://a.example.com/link")).toBe(true);
  expect(p.sent).toEqual([{ url: "https://a.example.com/link", source: "https://a.example.co.uk/home", trigger: "route" }]);
});

test("international and upper-case hosts match the stored ASCII rules", () => {
  const p = page();
  p.policy(false, true, [["*.xn--bj0bj06e.kr", true], ["xn--bcher-kva.example", true], ["fass.de", true]]);
  const routed = ["https://bücher.example/", "https://BÜCHER.Example.:8443/path", "https://xn--bcher-kva.example/", "https://a.한글.kr/", "https://FASS.de/"];
  for (const href of routed) expect(p.click(href)).toBe(true);
  for (const href of ["https://한글.kr/", "https://faß.de/", "https://name@bücher.example/"])
    expect(p.click(href)).toBe(false);
  expect(p.sent).toEqual(routed.map(href => ({ url: new URL(href).href, source: "https://a.example.co.uk/home", trigger: "route" })));
});

test("hosts the browser cannot address keep their native navigation", () => {
  const unsupported = ["foo_bar.example.com", "-bad.example.com", "bad-.example.com", "a..example.com", ".example.com",
    `${"a".repeat(64)}.example.com`, `${"a".repeat(61)}.`.repeat(4) + "example.com"];
  for (const automatic of [false, true]) for (const host of unsupported) {
    const p = page();
    p.policy(automatic, true, [["*.example.com", true]]);
    expect(p.click(`https://${host}/link`)).toBe(false);
    expect(p.sent).toBeEmpty();
  }
  const p = page();
  p.policy(true, true, [["*.example.com", true]]);
  expect(p.click("https://good.example.com/", { altKey: true })).toBe(true);
  expect(p.click("https://good.example.com/")).toBe(true);
  expect(p.click("http://[::1]:8080/panel")).toBe(true);
  expect(p.sent.map(message => (message as any).trigger)).toEqual(["alt", "route", "cross-site"]);
});

test("private, disconnected and cached pages do not take the click", () => {
  for (const kind of ["private", "disconnect", "pagehide", "broken-transport"]) {
    const p = page(kind === "private");
    p.policy(true);
    if (kind === "disconnect") p.peer.disconnect();
    if (kind === "pagehide") p.listeners.pagehide({ isTrusted: true });
    if (kind === "broken-transport") p.peer.postMessage = () => { throw Error(); };
    expect(p.click("https://example.net/", { altKey: true })).toBe(false);
    expect(p.sent).toBeEmpty();
  }
});

test("the page script hands over a canceled address exactly as the page serialized it", () => {
  const p = page();
  p.policy(false, true, [["*.example.com", true], ["xn--bcher-kva.example", true]]);
  const taken = ["https://a.example.com/seg[0]?k=1&q=one|two#state={tab:1}", "https://a.example.com./link", "https://xn--bcher-kva.example。/p"];
  for (const href of taken) expect(p.click(href)).toBe(true);
  expect(p.sent).toEqual(taken.map(href => ({ url: new URL(href).href, source: "https://a.example.co.uk/home", trigger: "route" })));
});
