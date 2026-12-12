(() => {
  if (window !== window.top || browser.extension.inIncognitoContext) return;
  let port, policy;
  function retire() {
    const peer = port;
    policy = null;
    port = null;
    try { peer?.disconnect(); } catch {}
  }
  function connect() {
    if (port) return;
    try {
      const peer = browser.runtime.connectNative("yeoyu_preview");
      port = peer;
      peer.onDisconnect.addListener(() => {
        if (port === peer) { port = null; policy = null; }
      });
      peer.onMessage.addListener(message => {
        if (port !== peer) return;
        if (message.type === "retire") retire();
        else if (message.type === "policy") {
          policy = { ...message, routes: JSON.parse(message.routesJson ?? "[]") };
        }
      });
    } catch {}
  }
  window.addEventListener("pageshow", event => { if (event.isTrusted) connect(); });
  window.addEventListener("pagehide", event => {
    if (event.isTrusted) retire();
  });
  window.addEventListener("click", event => {
    if (!port || !policy?.enabled || !event.isTrusted || !event.cancelable || event.defaultPrevented ||
        event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const path = event.composedPath();
    const anchor = path.find(node => node instanceof HTMLAnchorElement && node.hasAttribute("href"));
    if (!anchor || anchor.hasAttribute("download") || path.some(node => node.isContentEditable)) return;
    let url;
    try { url = new URL(anchor.href); } catch { return; }
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.href.length > 16384 ||
        url.href.split("#")[0] === location.href.split("#")[0]) return;
    const hostname = url.hostname.toLowerCase();
    const host = hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
    const supported = hostname.startsWith("[") || (host.length <= 253 && host.split(".").every(label =>
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)));
    if (!event.altKey && !supported) return;
    const rule = policy.routes?.find(([pattern]) =>
      pattern.startsWith("*.") ? host.endsWith(pattern.slice(1)) : host === pattern);
    if (!event.altKey && rule) {
      const target = anchor.target || document.querySelector("base[target]")?.target || "_self";
      if (!rule[1] || target.toLowerCase() !== "_self") return;
    }
    const route = !event.altKey && rule?.[1];
    if (!route && !event.altKey && (!policy.automatic || host === policy.site ||
        (policy.subdomains && host.endsWith("." + policy.site)))) return;
    try {
      port.postMessage({ url: url.href, source: location.href, trigger: event.altKey ? "alt" : route ? "route" : "cross-site" });
    } catch { return; }
    event.preventDefault();
    event.stopImmediatePropagation();
  }, { capture: true, passive: false });
  connect();
})();
