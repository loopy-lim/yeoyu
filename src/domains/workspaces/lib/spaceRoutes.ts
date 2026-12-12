import { toASCII } from "tr46";

export type SpaceRoute = { pattern: string; workspaceId: string };

function dnsName(value: string) {
  return value.length <= 253 && value.split(".").every(label =>
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
}

export function normalizeRoutePattern(input: string) {
  const pattern = input.trim().toLowerCase();
  return dnsName(pattern.replace(/^\*\./, "")) ? pattern : null;
}

export function sanitizeSpaceRoutes(value: unknown): SpaceRoute[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  return value.flatMap(row => {
    const pattern = typeof row?.pattern === "string" && normalizeRoutePattern(row.pattern);
    if (!pattern || !row.workspaceId || typeof row.workspaceId !== "string" || seen.has(pattern)) return [];
    seen.add(pattern);
    return [{ pattern, workspaceId: row.workspaceId }];
  });
}

export function orderedRoutes(rules: SpaceRoute[], spaces: readonly { id: string }[]) {
  return rules.filter(rule => spaces.some(space => space.id === rule.workspaceId)).sort((a, b) =>
    Number(a.pattern.startsWith("*.")) - Number(b.pattern.startsWith("*.")) || b.pattern.length - a.pattern.length);
}

export function routeForUrl(url: string, rules: SpaceRoute[]) {
  if (/[\s\\\u0000-\u001f\u007f]/.test(url)) return;
  const authority = /^https?:\/\/([^/?#]+)/i.exec(url)?.[1];
  if (!authority || authority.includes("@")) return;
  let host: string;
  try { host = new URL(url).hostname.replace(/\.$/, ""); } catch { return; }
  const ascii = toASCII(host, { checkBidi: true, checkJoiners: true });
  if (!ascii || !dnsName(ascii)) return;
  return rules.find(({ pattern }) => pattern.startsWith("*.") ? ascii.endsWith(pattern.slice(1)) : ascii === pattern)?.workspaceId;
}
