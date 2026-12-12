import type { HistoryEntry } from "@/domains/navigation/lib/history";
import {
  BUILTIN_SEARCH_ENGINES,
  type BuiltinSearchEngine,
  type SearchEngine,
  type SiteSearchEntry,
} from "@/domains/settings/lib/uiPreferences";

export type SearchEngineId = SearchEngine;

export const SEARCH_ENGINES: Record<
  BuiltinSearchEngine,
  { label: string; query: (q: string) => string }
> = {
  google: {
    label: "Google",
    query: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`,
  },
  naver: {
    label: "Naver",
    query: (q) =>
      `https://search.naver.com/search.naver?query=${encodeURIComponent(q)}`,
  },
  duckduckgo: {
    label: "DuckDuckGo",
    query: (q) => `https://duckduckgo.com/?q=${encodeURIComponent(q)}`,
  },
};

export function searchEngineOptions(entries: readonly SiteSearchEntry[]) {
  return [
    ...BUILTIN_SEARCH_ENGINES.map((id) => ({ id, label: SEARCH_ENGINES[id].label })),
    ...entries.map(({ id, label, keyword }) => ({
      id: `site:${id}` as const,
      label: `${label} (${keyword})`,
    })),
  ];
}

const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const DOMAINISH = /^\S+[.\u3001]\S+$/;

// Typed text becomes a URL when it carries a scheme or looks like a bare
// domain; anything else goes to the selected search engine.
export function normalizeInput(
  input: string,
  engine: SearchEngineId,
  siteSearches: readonly SiteSearchEntry[] = []
): string {
  const trimmed = input.trim();
  if (!trimmed) return "";
  // A hostname followed by a numeric port is not a URI scheme. Bracketed
  // IPv6 and localhost also remain addresses without needing a dot.
  const hostWithPort =
    /^(?:\[[0-9a-f:.]+\]|localhost|[^\s/:?#]+\.[^\s/:?#]+):\d+(?:[/?#]|$)/i.test(
      trimmed
    );
  const localAddress = /^(?:localhost|\[[0-9a-f:.]+\])(?:[/:?#]|$)/i.test(
    trimmed
  );
  if (SCHEME.test(trimmed) && !hostWithPort) return trimmed;
  if (
    (hostWithPort || localAddress || DOMAINISH.test(trimmed)) &&
    !/\s/.test(trimmed)
  ) {
    const url = `https://${trimmed}`;
    try {
      return new URL(url).toString();
    } catch {
      return url;
    }
  }
  const site = resolveSiteSearch(trimmed, siteSearches);
  if (site) return site;
  const builtin = BUILTIN_SEARCH_ENGINES.find((id) => id === engine);
  if (builtin) return SEARCH_ENGINES[builtin].query(trimmed);
  const custom = siteSearches.find((entry) => `site:${entry.id}` === engine);
  return custom ? searchUrl(custom, trimmed) : "";
}

// "keyword terms" routes to a user-defined site search; anything else is not
// one. Terms are URI-encoded into the template's single "%s" placeholder.
export function resolveSiteSearch(
  input: string,
  entries: readonly SiteSearchEntry[]
): string | null {
  const trimmed = input.trim();
  const match = /^(\S+)\s+(.+)$/.exec(trimmed);
  if (!match) return null;
  const keyword = match[1].toLowerCase();
  const entry = entries.find((candidate) => candidate.keyword === keyword);
  if (!entry) return null;
  return searchUrl(entry, match[2].trim());
}

function searchUrl(entry: SiteSearchEntry, terms: string) {
  return entry.urlTemplate.replace("%s", encodeURIComponent(terms));
}

/** Arc Tab-to-search: exact keyword or a unique prefix becomes the site mode. */
export function matchSiteSearchKeyword(
  query: string,
  entries: readonly SiteSearchEntry[]
): SiteSearchEntry | null {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed || /\s/.test(query.trim())) return null;
  const exact = entries.find((entry) => entry.keyword === trimmed);
  if (exact) return exact;
  const prefixes = entries.filter((entry) => entry.keyword.startsWith(trimmed));
  return prefixes.length === 1 ? prefixes[0] : null;
}

export interface Suggestion {
  url: string;
  title: string;
  source: "favorite" | "history" | "bookmark" | "tab";
  tabId?: string;
}

export type SuggestionSources = {
  favorites: { id?: string; url: string; title: string }[];
  bookmarks: { url: string; title: string }[];
  tabs: { id?: string; url: string; title: string }[];
  history: HistoryEntry[];
};

export function suggest(
  query: string,
  sources: SuggestionSources,
  limit = 6
): Suggestion[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const seen = new Set<string>();
  const out: Suggestion[] = [];
  const push = (
    url: string,
    title: string,
    source: Suggestion["source"],
    tabId?: string
  ) => {
    if (out.length >= limit || seen.has(url)) return;
    const haystack = `${title} ${url}`.toLowerCase();
    if (!haystack.includes(needle)) return;
    seen.add(url);
    out.push({ url, title: title || url, source, ...(tabId ? { tabId } : {}) });
  };
  sources.favorites.forEach((item) =>
    push(item.url, item.title, "favorite", item.id)
  );
  sources.tabs.forEach((item) => push(item.url, item.title, "tab", item.id));
  sources.bookmarks.forEach((item) => push(item.url, item.title, "bookmark"));
  sources.history.forEach((entry) => push(entry.url, entry.title, "history"));
  return out;
}
