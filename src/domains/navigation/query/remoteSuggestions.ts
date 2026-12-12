import type { SiteSearchEntry } from "@/domains/settings/lib/uiPreferences";
import { matchSiteSearchKeyword, SEARCH_ENGINES } from "./suggestions";

const endpoints = {
  google: "https://suggestqueries.google.com/complete/search?client=firefox&q=",
  naver: "https://ac.search.naver.com/nx/ac?q_enc=utf-8&st=100&r_format=json&r_enc=utf-8&q=",
  duckduckgo: "https://duckduckgo.com/ac/?type=list&q=",
};

export function suggestionScope(enabled: boolean, tab: { id: string; private?: boolean } | null) {
  return enabled && tab && !tab.private ? tab.id : undefined;
}

export function suggestionRequest(engine: string, input: string, sites: readonly SiteSearchEntry[] = []) {
  if (engine !== "google" && engine !== "naver" && engine !== "duckduckgo") return;
  const query = input.trim();
  if (query.length < 2 || query.length > 100 || !/^[\p{L}\p{M}\p{N} '’-]+$/u.test(query) || !/\p{L}/u.test(query)) return;
  if (/^localhost\b/i.test(query) || matchSiteSearchKeyword(query, sites)) return;
  const first = query.split(/\s+/, 1)[0]!.toLowerCase();
  if (sites.some((site) => site.keyword === first)) return;
  return { engine, query, url: endpoints[engine] + encodeURIComponent(query) } as const;
}

export type SearchSuggestion = { kind: "remote"; label: string; url: string; provider: string };

export async function fetchSuggestions(
  request: NonNullable<ReturnType<typeof suggestionRequest>>,
  signal: AbortSignal
): Promise<SearchSuggestion[]> {
  const response = await fetch(request.url, { signal, credentials: "omit" });
  if (!response.ok) return [];
  const data: unknown = await response.json();
  const naver = request.engine === "naver";
  const rows: unknown = naver
    ? (data as { items?: unknown[] } | null)?.items?.[0]
    : Array.isArray(data) ? data[1] : null;
  if (!Array.isArray(rows)) return [];
  const provider = SEARCH_ENGINES[request.engine];
  const seen = new Set([request.query.toLowerCase()]);
  const results: SearchSuggestion[] = [];
  for (const row of rows) {
    const text = naver && Array.isArray(row) ? row[0] : row;
    if (typeof text !== "string" || text.length > 160 || /[\u0000-\u001f\u007f]/.test(text)) continue;
    const label = text.trim();
    if (!label || seen.has(label.toLowerCase())) continue;
    seen.add(label.toLowerCase());
    results.push({ kind: "remote", label, url: provider.query(label), provider: provider.label });
    if (results.length === 3) break;
  }
  return results;
}
