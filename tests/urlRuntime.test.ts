import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

test("bookmark identity uses the same canonical addresses under the mobile URL parser", async () => {
  // Isolate the native Blob/platform ports: the controller itself must
  // remain loadable without React Native, and no global mock leaks out.
  const probe = `
    import { mock } from 'bun:test';
    mock.module('react-native', () => ({NativeModules: {}, Platform: {OS: 'android', Version: 35}}));
    await import('react-native-url-polyfill/auto');
    const { bookmarkUrlKey } = await import('./src/app/lib/BrowserController');
    console.log(JSON.stringify([
      bookmarkUrlKey('https://EXAMPLE.com'),
      bookmarkUrlKey('localhost:8080/Docs'),
      bookmarkUrlKey('https://example.com/Docs?Query=A#Part'),
      bookmarkUrlKey('http://www.example.com')
    ]));
  `;
  const child = Bun.spawn([process.execPath, "-e", probe], {
    cwd: new URL("..", import.meta.url).pathname,
    stdout: "pipe",
    stderr: "pipe",
  });
  const [status, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  expect(stderr).toBe("");
  expect(status).toBe(0);
  expect(JSON.parse(stdout)).toEqual([
    "https://example.com/",
    "https://localhost:8080/Docs",
    "https://example.com/Docs?Query=A#Part",
    "http://www.example.com/",
  ]);
});

const routes = [
  { pattern: "*.example.com", workspaceId: "wild" },
  { pattern: "xn--bcher-kva.example", workspaceId: "books" },
  { pattern: "*.xn--bj0bj06e.kr", workspaceId: "kr" },
  { pattern: "xn--fa-hia.de", workspaceId: "sharp" },
  { pattern: "fass.de", workspaceId: "flat" },
];
const addresses: [url: string, workspaceId?: string][] = [
  ["https://bücher.example/", "books"], ["https://BÜCHER.Example./p", "books"], ["https://xn--bcher-kva.example/", "books"],
  ["https://a.bücher.example.com/", "wild"], ["https://a.한글.kr/", "kr"], ["https://한글.kr/"],
  ["https://faß.de/", "sharp"], ["https://FASS.de/", "flat"], ["https://fass.de/", "flat"],
  ["https://good.example.com/", "wild"], ["https://example.com/"], ["https://notexample.com/"],
  ["https://a.example.com。/", "wild"], ["https://a.example.com．/", "wild"], ["https://a.example.com｡/", "wild"],
  ["https://a.example.com../"], ["https://bücher.example。/", "books"],
  ["https://a.example.com/search?q=C:\\path", "wild"],
  ["https://name@bücher.example/"], ["https://bücher.example@evil.com/"],
  ["https://foo_bar.example.com/"], ["https://-bad.example.com/"], ["https://bad-.example.com/"],
  ["https://a..example.com/"], ["https://.example.com/"],
  [`https://${"a".repeat(64)}.example.com/`], [`https://${"a".repeat(61)}.`.repeat(4) + "example.com/"],
];

test("space routes resolve the same addresses under the mobile URL parser and the page script", async () => {
  const probe = `
    import { mock } from 'bun:test';
    mock.module('react-native', () => ({NativeModules: {}, Platform: {OS: 'android', Version: 35}}));
    await import('react-native-url-polyfill/auto');
    const { routeForUrl } = await import('./src/domains/workspaces/lib/spaceRoutes');
    const { routes, urls } = JSON.parse(process.env.ROUTES);
    console.log(JSON.stringify(urls.map(url => routeForUrl(url, routes) ?? null)));
  `;
  const child = Bun.spawn([process.execPath, "-e", probe], {
    cwd: new URL("..", import.meta.url).pathname,
    env: { ...process.env, ROUTES: JSON.stringify({ routes, urls: addresses.map(([url]) => url) }) },
    stdout: "pipe",
    stderr: "pipe",
  });
  const [status, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  expect(stderr).toBe("");
  expect(status).toBe(0);
  expect(JSON.parse(stdout)).toEqual(addresses.map(([, workspaceId]) => workspaceId ?? null));

  const script = readFileSync(new URL("../android/app/src/main/assets/yeoyu-preview/content.js", import.meta.url), "utf8");
  let click: (event: any) => void, receive: (_policy: any) => void = () => {};
  const sent: unknown[] = [];
  const peer = { postMessage(message: unknown) { sent.push(message); }, onDisconnect: { addListener() {} }, onMessage: { addListener(fn: typeof receive) { receive = fn; } } };
  const window: any = { addEventListener(name: string, fn: (event: any) => void) { if (name === "click") click = fn; } };
  window.top = window;
  class Anchor {
    constructor(public href: string) {}
    hasAttribute(name: string) { return name === "href"; }
  }
  runInNewContext(script, { window, URL, HTMLAnchorElement: Anchor, location: new URL("https://source.test/page"),
    document: { querySelector: () => null }, browser: { extension: { inIncognitoContext: false }, runtime: { connectNative: () => peer } } });
  receive({ type: "policy", enabled: true, automatic: false, routesJson: JSON.stringify(routes.map(route => [route.pattern, true])) });
  const taken = addresses.map(([url]) => {
    let canceled = false;
    sent.length = 0;
    click({ isTrusted: true, cancelable: true, button: 0, composedPath: () => [new Anchor(url)],
      preventDefault() { canceled = true; }, stopImmediatePropagation() {} });
    return canceled ? [(sent[0] as any).trigger] : sent.length;
  });
  expect(taken).toEqual(addresses.map(([, workspaceId]) => workspaceId ? ["route"] : 0));
});
