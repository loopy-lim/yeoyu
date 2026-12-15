import { platform, type WebViewRef } from "nsh";

export const isDesktop = ["linux", "macos", "windows"].includes(platform.os);

const pages = new Map<string, { ref: WebViewRef; zoom: number; search: number }>();

export function attachDesktopPage(id: string, ref: WebViewRef) {
  const page = { ref, zoom: 100, search: 0 };
  pages.set(id, page);
  return () => {
    if (pages.get(id) === page) pages.delete(id);
  };
}

export function loadDesktopPage(id: string, url: string) {
  if (/^https?:\/\//i.test(url)) pages.get(id)?.ref.load({ src: url });
}

export function zoomDesktopPage(id: string, direction: "in" | "out" | "reset") {
  const page = pages.get(id);
  if (!page) return;
  const next = direction === "reset" ? 100 : page.zoom + (direction === "in" ? 10 : -10);
  page.zoom = Math.min(300, Math.max(50, next));
  page.ref.injectJavaScript(`document.documentElement.style.zoom = '${page.zoom}%'`);
}

const pageText = `(() => {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const selection = window.getSelection();
  const rows = [];
  let length = 0;
  while (rows.length < 20000 && length < 1000000 && walker.nextNode()) {
    const node = walker.currentNode;
    const text = node.parentElement?.getClientRects().length ? node.data.slice(0, 1000000 - length) : '';
    length += text.length;
    rows.push([text, node === selection.anchorNode ? selection.anchorOffset : -1]);
  }
  return rows;
})()`;

export async function findDesktopText(id: string, text: string, backward: boolean) {
  const page = pages.get(id);
  if (!page) return;
  const token = ++page.search;
  if (!text) {
    page.ref.injectJavaScript("window.getSelection()?.removeAllRanges()");
    return;
  }
  const result = await page.ref.evaluate(pageText).catch(() => null);
  if (!Array.isArray(result?.value) || pages.get(id) !== page || token !== page.search) return;
  const query = new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "giu");
  const matches: { node: number; start: number; end: number }[] = [];
  let selected = -1;
  for (const [node, row] of result.value.slice(0, 20000).entries()) {
    if (!Array.isArray(row) || typeof row[0] !== "string") return;
    for (const match of row[0].matchAll(query)) {
      if (match.index === row[1]) selected = matches.length;
      matches.push({ node, start: match.index, end: match.index + match[0].length });
      if (matches.length === 5000) break;
    }
    if (matches.length === 5000) break;
  }
  if (!matches.length) return page.ref.injectJavaScript("window.getSelection()?.removeAllRanges()");
  const index = backward ? (selected < 0 ? matches.length : selected) - 1 : selected + 1;
  const { node, start, end } = matches[(index + matches.length) % matches.length];
  page.ref.injectJavaScript(`(() => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let i = 0; i <= ${node}; i++) if (!walker.nextNode()) return;
    const n = walker.currentNode;
    if (n.length < ${end}) return;
    window.getSelection().setBaseAndExtent(n, ${start}, n, ${end});
    n.parentElement.scrollIntoView({ block: 'center' });
  })()`);
}
