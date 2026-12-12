import { readSpacePalettes, type SpaceStyle } from "@/domains/workspaces/lib/spacePalette";
import { sanitizeSpaceRoutes, type SpaceRoute } from "@/domains/workspaces/lib/spaceRoutes";
import { clampSidebarWidth } from "@/domains/workspaces/lib/sidebarSizing";
import { archivePeriods, type ArchiveDays, type TabView } from "@/domains/tabs/lib/tabArchive";
import { defaultToolbar, readToolbar, type ToolbarLayout } from "./toolbar";

export type Appearance = "lavender" | "warm";
export type ColorSource = "appearance" | "space" | "custom";
export type ColorMode = "system" | "light" | "dark";
export type ResolvedColorMode = Exclude<ColorMode, "system">;
export type LanguagePreference = "system" | "ko" | "en";

export type ThemePreset = {
  appearance: Appearance;
  colorMode: ColorMode;
  colorSource: ColorSource;
  customColor?: string;
};

export function currentThemePreset(ui: UiPreferences): ThemePreset {
  return {
    appearance: ui.appearance,
    colorMode: ui.colorMode ?? "system",
    colorSource: ui.colorSource ?? "space",
    customColor: ui.customColor,
  };
}

function readThemePreset(value: unknown): ThemePreset | undefined {
  if (!value || typeof value !== "object") return;
  const { appearance, colorMode, colorSource, customColor } = value as Partial<ThemePreset>;
  if (appearance !== "lavender" && appearance !== "warm") return;
  if (colorMode !== "system" && colorMode !== "light" && colorMode !== "dark") return;
  const color = normalizeCustomColor(customColor);
  if (colorSource === "space" || colorSource === "appearance")
    return { appearance, colorMode, colorSource, customColor: color ?? undefined };
  if (colorSource === "custom" && color)
    return { appearance, colorMode, colorSource, customColor: color };
}

export function normalizeLanguage(value: unknown): LanguagePreference {
  return value === "ko" || value === "en" ? value : "system";
}

export function normalizeColorMode(value: unknown): ColorMode {
  return value === "light" || value === "dark" ? value : "system";
}

// Which edge carries the compact toolbar (issue #19). "hybrid" is reserved
// for the top-address + bottom-tabs slice; until it ships the resolver
// reads it as the current top structure.
export type PhoneChromeLayout = "bottom" | "top" | "hybrid";

export function normalizePhoneChromeLayout(
  value: unknown
): PhoneChromeLayout | undefined {
  return value === "bottom" || value === "top" || value === "hybrid"
    ? value
    : undefined;
}

// Missing means follow the window tier: compact windows dock the toolbar at
// the bottom, everything else keeps the top row. An explicit choice only
// re-layouts the compact tier — a tablet never moves for a phone pick.
export function resolvePhoneChromeLayout(
  layout: PhoneChromeLayout | undefined,
  compactWindow: boolean
): PhoneChromeLayout {
  if (!compactWindow) return "top";
  return layout ?? "bottom";
}

export function resolveColorMode(
  mode: ColorMode | undefined,
  systemScheme?: ResolvedColorMode | null
): ResolvedColorMode {
  return mode === "light" || mode === "dark" ? mode : systemScheme === "dark" ? "dark" : "light";
}

export function normalizeCustomColor(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const hex = value.trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(hex))
    return `#${hex.split("").map((digit) => digit + digit).join("").toLowerCase()}`;
  return /^[0-9a-f]{6}$/i.test(hex) ? `#${hex.toLowerCase()}` : null;
}
export const BUILTIN_SEARCH_ENGINES = ["google", "naver", "duckduckgo"] as const;
export type BuiltinSearchEngine = (typeof BUILTIN_SEARCH_ENGINES)[number];
export type SearchEngine = BuiltinSearchEngine | `site:${string}`;

// A user-defined site search. Typing "<keyword> <terms>" in the address
// field searches that site; urlTemplate carries exactly one "%s" that the
// encoded terms replace.
export interface SiteSearchEntry {
  id: string;
  keyword: string;
  label: string;
  urlTemplate: string;
}
export const SITE_SEARCH_KEYWORD_PATTERN = /^[a-z0-9_-]{1,32}$/;
export const SITE_SEARCH_MAX_ENTRIES = 32;

export function validSearchTemplate(template: string): boolean {
  if (template.split("%s").length !== 2 || /[\s\\]/.test(template)) return false;
  const authority = /^https?:\/\/[^/?#]+/i.exec(template)?.[0];
  if (!authority || authority.includes("%s")) return false;
  try {
    const url = new URL(template.replace("%s", "probe"));
    return !!url.hostname && !url.username && !url.password;
  } catch {
    return false;
  }
}

function resolveSearchEngine(engine: unknown, entries: SiteSearchEntry[]): SearchEngine {
  const builtin = BUILTIN_SEARCH_ENGINES.find((id) => id === engine);
  if (builtin) return builtin;
  const site = entries.find((entry) => `site:${entry.id}` === engine);
  return site ? `site:${site.id}` : defaultUiPreferences.searchEngine;
}

export interface SiteBoost {
  host: string;
  css: string;
  enabled: boolean;
}

// New-tab dashboard shortcut (issue #10): a pinned site the blank tab
// navigates to. Distinct from favorite tabs — those are live tabs surfaced
// by the sidebar and Quick Open, never duplicated onto the dashboard.
export interface NewTabShortcut {
  id: string;
  title: string;
  url: string;
}
export const NEW_TAB_SHORTCUT_MAX = 12;

/** Canonical shortcut address: http(s) only, no credentials, bare hosts
 *  gain https. Returns null when the input cannot be a site address. */
export function normalizeShortcutUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || /[\u0000- ]/.test(trimmed)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const url = new URL(withScheme);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      !url.hostname
    )
      return null;
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

export const shortcutHost = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

export function shortcutId(url: string): string {
  return `shortcut-${Date.now().toString(36)}-${shortcutHost(url).replace(
    /[^a-z0-9]+/gi,
    "-"
  )}`;
}

// Site permission kinds the chrome can grant. camera/microphone/geolocation/
// notifications additionally require the matching Android runtime permission;
// the chrome requests it before the toggle turns on.
export type PermissionKind =
  | "geolocation"
  | "notifications"
  | "persistent-storage"
  | "autoplay"
  | "camera"
  | "microphone";

export type PermissionMap = Record<PermissionKind, boolean>;;
export const PERMISSION_KINDS: PermissionKind[] = [
  "geolocation",
  "notifications",
  "persistent-storage",
  "autoplay",
  "camera",
  "microphone",
];

// Kinds that additionally need the matching Android runtime permission
// before a site request can be granted.
export const PERMISSION_RUNTIME_KINDS: ReadonlySet<PermissionKind> = new Set([
  "geolocation",
  "notifications",
  "camera",
  "microphone",
]);

export const PERMISSION_LABELS: Record<PermissionKind, string> = {
  geolocation: "Location",
  notifications: "Notifications",
  "persistent-storage": "Persistent storage",
  autoplay: "Autoplay",
  camera: "Camera",
  microphone: "Microphone",
};

// Frame padding is stored per side in physical px (the unit the user tunes
// in Settings) and divided by PixelRatio at render time; each side clamps
// to 0..64. The left side defaults to none: next to the sidebar's own
// padding it reads as dead space.
export type FrameSide = "left" | "right" | "top" | "bottom";
export const FRAME_SIDES: FrameSide[] = ["left", "right", "top", "bottom"];
export interface FramePadding {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
export const FRAME_PX_MIN = 0;
export const FRAME_PX_MAX = 64;
export const FRAME_PX_STEP = 4;
export const FRAME_PX_DEFAULT = 20;
export const defaultFramePadding: FramePadding = {
  left: 0,
  right: FRAME_PX_DEFAULT,
  top: FRAME_PX_DEFAULT,
  bottom: FRAME_PX_DEFAULT,
};

export interface UiPreferences {
  spaceRoutes: SpaceRoute[];
  sidebarCollapsed: boolean;
  toolbarHidden?: boolean;
  // Expanded sidebar width in dp; user-draggable (Arc's resizable sidebar).
  sidebarWidth: number;
  toolbar: ToolbarLayout;
  appearance: Appearance;
  language?: LanguagePreference;
  // Optional for legacy callers and archives; missing means follow the system.
  colorMode?: ColorMode;
  // Missing fields preserve the original behavior: follow the current Space.
  colorSource?: ColorSource;
  customColor?: string;
  spacePalettes?: Record<string, SpaceStyle>;
  savedTheme?: ThemePreset;
  fullscreen: boolean;
  autoPictureInPicture: boolean;
  externalLinksInLittleArc: boolean;
  searchEngine: SearchEngine;
  siteSearches: SiteSearchEntry[];
  remoteSuggestions: boolean;
  tabArchiveDays: ArchiveDays;
  tabView: TabView;
  boosts: SiteBoost[];
  newTabShortcuts: NewTabShortcut[];
  framePx: FramePadding;
  // Missing means follow the window tier (compact → bottom bar, issue #19).
  phoneChromeLayout?: PhoneChromeLayout;
  // The sidebar web panel currently shown in the sidebar's panel view;
  // missing means the library (tabs/bookmarks) view. Panel membership lives
  // on the tabs themselves; this only remembers the open view across
  // restarts. Stale ids (a removed or private panel) fall back to the
  // library at render time.
  sidebarPanelId?: string;
  // Crash-recovery marker for the Little Arc overlay, not a user setting: the
  // external tab id persists while the card is open so a session that died
  // with it open reopens the overlay on boot instead of leaking its temporary
  // tab into the sidebar. Cleared on close and promote.
  littleArcActiveTabId?: string;
}

export type UiPreferenceAction =
  | { type: "toggleSidebar" }
  | { type: "setSidebarCollapsed"; collapsed: boolean }
  | { type: "toggleToolbar" }
  | { type: "showToolbar" }
  | { type: "setSidebarWidth"; width: number }
  | { type: "setToolbar"; toolbar: ToolbarLayout }
  | { type: "setAppearance"; appearance: Appearance }
  | { type: "setLanguage"; language: LanguagePreference }
  | { type: "setColorMode"; colorMode: ColorMode }
  | { type: "setColorSource"; source: ColorSource }
  | { type: "setCustomColor"; color: string }
  | { type: "setSpacePalette"; id: string; palette: SpaceStyle | null }
  | { type: "saveTheme" }
  | { type: "applyTheme"; preset: ThemePreset }
  | { type: "resetColors" }
  | { type: "resetLayout" }
  | { type: "setFullscreen"; fullscreen: boolean }
  | { type: "setAutoPictureInPicture"; enabled: boolean }
  | { type: "setSpaceRoutes"; rules: SpaceRoute[] }
  | { type: "setExternalLinksInLittleArc"; enabled: boolean }
  | { type: "setSearchEngine"; searchEngine: SearchEngine }
  | { type: "setSiteSearches"; siteSearches: SiteSearchEntry[] }
  | { type: "setRemoteSuggestions"; enabled: boolean }
  | { type: "setTabArchiveDays"; days: ArchiveDays }
  | { type: "setTabView"; view: TabView }
  | { type: "setBoosts"; boosts: SiteBoost[] }
  | { type: "setNewTabShortcuts"; shortcuts: NewTabShortcut[] }
  | { type: "setFramePx"; side: FrameSide; value: number }
  | { type: "setPhoneChromeLayout"; layout: PhoneChromeLayout }
  | { type: "setSidebarPanel"; id: string | null }
  | { type: "setLittleArcActiveTab"; id: string | null }
  | { type: "restore"; preferences: UiPreferences };

export const defaultUiPreferences: UiPreferences = {
  sidebarCollapsed: false,
  toolbarHidden: false,
  sidebarWidth: 240,
  toolbar: defaultToolbar,
  appearance: "lavender",
  language: "system",
  colorMode: "system",
  fullscreen: true,
  autoPictureInPicture: true,
  spaceRoutes: [],
  externalLinksInLittleArc: true,
  searchEngine: "google",
  siteSearches: [],
  remoteSuggestions: false,
  tabArchiveDays: 0,
  tabView: "grid",
  boosts: [],
  newTabShortcuts: [],
  framePx: { ...defaultFramePadding },
};

// Empty means invalid; keep the original draft so its editor can explain why.
function parseBoostHostname(host: string): string {
  const value = host.trim();
  if (!value || /[\u0000-\u0020\u007f\\]/.test(value)) return "";
  try {
    const url = new URL(value.includes("://") ? value : `https://${value}`);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return "";
    const hostname = url.hostname.toLowerCase();
    const dnsName = hostname.replace(/\.$/, "");
    if (!hostname.startsWith("[") && (dnsName.length > 253 || !dnsName.split(".").every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)))) return "";
    return hostname;
  } catch { return ""; }
}

// Apply this matching transform once to each original hostname, on both sides.
// Stored hosts retain www so repeated normalization cannot broaden their scope.
export function normalizeBoostHost(host: string): string {
  return parseBoostHostname(host).replace(/^www\./, "");
}

export interface BoostDraftError {
  host?: string;
  css?: string;
  hostCode?: "required" | "invalid" | "duplicate";
  cssCode?: "required";
}

/** Validate the complete replacement before Save; never silently remove an unfinished row. */
export function validateBoostDrafts(drafts: readonly SiteBoost[]): {
  valid: boolean;
  boosts: SiteBoost[];
  errors: BoostDraftError[];
} {
  const errors: BoostDraftError[] = drafts.map(() => ({}));
  const hosts = new Map<string, number>();
  const boosts = drafts.map((draft, index) => {
    const host = parseBoostHostname(draft.host);
    const matchHost = host.replace(/^www\./, "");
    if (!host || !matchHost) {
      errors[index].hostCode = draft.host.trim() ? "invalid" : "required";
      errors[index].host = draft.host.trim() ? "Enter a valid hostname or HTTP(S) address without login details." : "Enter a site hostname.";
    }
    if (!draft.css.trim()) {
      errors[index].cssCode = "required";
      errors[index].css = "Enter CSS or remove this boost.";
    }
    const previous = hosts.get(matchHost);
    if (host && previous !== undefined) {
      errors[previous].hostCode = errors[index].hostCode = "duplicate";
      errors[previous].host = errors[index].host = `Duplicate host: ${matchHost}. Keep one boost for this host.`;
    } else if (host) hosts.set(matchHost, index);
    return { ...draft, host };
  });
  return { valid: errors.every((error) => !error.host && !error.css), boosts, errors };
}

export function reduceUiPreferences(
  preferences: UiPreferences,
  action: UiPreferenceAction
): UiPreferences {
  if (action.type === "restore") {
    const livePreviewId = preferences.littleArcActiveTabId;
    return livePreviewId
      ? { ...action.preferences, littleArcActiveTabId: livePreviewId }
      : action.preferences;
  }
  if (action.type === "setSidebarPanel") {
    // Same value → same object so persistence does not rewrite the store.
    const next = action.id ?? undefined;
    return preferences.sidebarPanelId === next
      ? preferences
      : { ...preferences, sidebarPanelId: next };
  }
  if (action.type === "setLittleArcActiveTab") {
    // Same value → same object: implicit-dismiss paths clear the marker on
    // every tab activation, and the no-op keeps identity stable so
    // persistence does not rewrite an unchanged store.
    const next = action.id ?? undefined;
    return preferences.littleArcActiveTabId === next
      ? preferences
      : { ...preferences, littleArcActiveTabId: next };
  }
  if (action.type === "setLanguage") return { ...preferences, language: action.language };
  if (action.type === "setColorMode") return { ...preferences, colorMode: action.colorMode };
  if (action.type === "setCustomColor") {
    const color = normalizeCustomColor(action.color);
    return color ? { ...preferences, colorSource: "custom", customColor: color } : preferences;
  }
  if (action.type === "setColorSource") {
    if (action.source === "custom" && !normalizeCustomColor(preferences.customColor)) return preferences;
    return { ...preferences, colorSource: action.source };
  }
  if (action.type === "setSpacePalette") {
    if (!action.palette && !preferences.spacePalettes?.[action.id]) return preferences;
    const spacePalettes = { ...preferences.spacePalettes };
    if (action.palette) spacePalettes[action.id] = action.palette;
    else delete spacePalettes[action.id];
    return { ...preferences, spacePalettes };
  }
  if (action.type === "saveTheme")
    return { ...preferences, savedTheme: currentThemePreset(preferences) };
  if (action.type === "applyTheme") {
    const preset = readThemePreset(action.preset);
    if (!preset) return preferences;
    const savedTheme = preferences.savedTheme ?? currentThemePreset(preferences);
    return { ...preferences, ...preset, savedTheme };
  }
  if (action.type === "resetColors") {
    const { colorSource: _source, customColor: _color, savedTheme: _saved, ...rest } = preferences;
    return { ...rest, appearance: defaultUiPreferences.appearance, colorMode: "system" };
  }
  if (action.type === "resetLayout") {
    // The chrome layout is part of the layout reset: back to following the
    // window tier instead of a stale phone pick.
    const { phoneChromeLayout: _chrome, ...rest0 } = preferences;
    const { sidebarPanelId: _panel, ...rest } = rest0;
    return { ...rest, toolbar: defaultToolbar, sidebarWidth: defaultUiPreferences.sidebarWidth,
      sidebarCollapsed: defaultUiPreferences.sidebarCollapsed, toolbarHidden: false, framePx: { ...defaultFramePadding } };
  }
  if (action.type === "toggleSidebar") {
    return {
      ...preferences,
      sidebarCollapsed: !preferences.sidebarCollapsed,
    };
  }
  if (action.type === "showToolbar") return preferences.toolbarHidden ? { ...preferences, toolbarHidden: false } : preferences;
  if (action.type === "toggleToolbar") return { ...preferences, toolbarHidden: !preferences.toolbarHidden };
  if (action.type === "setSidebarCollapsed") {
    return { ...preferences, sidebarCollapsed: action.collapsed };
  }
  if (action.type === "setToolbar") return { ...preferences, toolbar: readToolbar(action.toolbar) };
  if (action.type === "setSidebarWidth") {
    if (!Number.isFinite(action.width)) return preferences;
    return {
      ...preferences,
      sidebarWidth: clampSidebarWidth(action.width),
    };
  }
  if (action.type === "setFullscreen") {
    return { ...preferences, fullscreen: action.fullscreen };
  }
  if (action.type === "setAutoPictureInPicture") {
    return { ...preferences, autoPictureInPicture: action.enabled };
  }
  if (action.type === "setSpaceRoutes") return { ...preferences, spaceRoutes: sanitizeSpaceRoutes(action.rules) };
  if (action.type === "setExternalLinksInLittleArc") {
    return { ...preferences, externalLinksInLittleArc: action.enabled };
  }
  if (action.type === "setSearchEngine") {
    return { ...preferences, searchEngine: resolveSearchEngine(action.searchEngine, preferences.siteSearches) };
  }
  if (action.type === "setSiteSearches") {
    const siteSearches = sanitizeSiteSearches(action.siteSearches);
    return { ...preferences, siteSearches, searchEngine: resolveSearchEngine(preferences.searchEngine, siteSearches) };
  }
  if (action.type === "setBoosts") {
    return { ...preferences, boosts: action.boosts };
  }
  if (action.type === "setTabArchiveDays") return { ...preferences, tabArchiveDays: action.days };
  if (action.type === "setTabView") return { ...preferences, tabView: action.view };
  if (action.type === "setRemoteSuggestions")
    return { ...preferences, remoteSuggestions: action.enabled };
  if (action.type === "setNewTabShortcuts") {
    return { ...preferences, newTabShortcuts: action.shortcuts };
  }
  if (action.type === "setFramePx") {
    return {
      ...preferences,
      framePx: {
        ...preferences.framePx,
        [action.side]: Math.max(
          FRAME_PX_MIN,
          Math.min(FRAME_PX_MAX, Math.round(action.value))
        ),
      },
    };
  }
  if (action.type === "setPhoneChromeLayout") {
    return { ...preferences, phoneChromeLayout: action.layout };
  }
  return { ...preferences, appearance: action.appearance };
}

type ReadPreferences = () => Promise<string | null>;
type SavePreferences = (json: string) => Promise<void>;

const isBoost = (boost: unknown): boost is SiteBoost =>
  typeof boost === "object" &&
  boost !== null &&
  typeof (boost as SiteBoost).host === "string" &&
  typeof (boost as SiteBoost).css === "string";

const sanitizeBoosts = (value: unknown): SiteBoost[] =>
  Array.isArray(value)
    ? value.filter(isBoost).map((boost) => ({
        host: boost.host,
        css: boost.css,
        enabled: boost.enabled !== false,
      }))
    : [];

// Drops malformed or conflicting rows instead of failing the whole restore;
// the surviving set keeps its order.
const sanitizeSiteSearches = (value: unknown): SiteSearchEntry[] => {
  if (!Array.isArray(value)) return [];
  const entries: SiteSearchEntry[] = [];
  const keywords = new Set<string>();
  for (const raw of value) {
    if (entries.length >= SITE_SEARCH_MAX_ENTRIES) break;
    if (typeof raw !== "object" || raw === null) continue;
    const candidate = raw as Partial<SiteSearchEntry>;
    if (
      typeof candidate.id !== "string" ||
      !candidate.id ||
      typeof candidate.keyword !== "string" ||
      typeof candidate.label !== "string" ||
      typeof candidate.urlTemplate !== "string" ||
      !validSearchTemplate(candidate.urlTemplate) ||
      entries.some((entry) => entry.id === candidate.id)
    )
      continue;
    const keyword = candidate.keyword.toLowerCase();
    if (
      !SITE_SEARCH_KEYWORD_PATTERN.test(keyword) ||
      keywords.has(keyword)
    )
      continue;
    keywords.add(keyword);
    entries.push({
      id: candidate.id,
      keyword,
      label: candidate.label || keyword,
      urlTemplate: candidate.urlTemplate,
    });
  }
  return entries;
};

// Drops malformed shortcuts and collapses duplicates (by id or normalized
// URL) instead of failing the whole restore; order is preserved.
const sanitizeNewTabShortcuts = (value: unknown): NewTabShortcut[] => {
  if (!Array.isArray(value)) return [];
  const shortcuts: NewTabShortcut[] = [];
  const ids = new Set<string>();
  const urls = new Set<string>();
  for (const raw of value) {
    if (shortcuts.length >= NEW_TAB_SHORTCUT_MAX) break;
    if (typeof raw !== "object" || raw === null) continue;
    const candidate = raw as Partial<NewTabShortcut>;
    if (typeof candidate.id !== "string" || !candidate.id) continue;
    const url =
      typeof candidate.url === "string"
        ? normalizeShortcutUrl(candidate.url)
        : null;
    if (!url || ids.has(candidate.id) || urls.has(url)) continue;
    ids.add(candidate.id);
    urls.add(url);
    shortcuts.push({
      id: candidate.id,
      title:
        typeof candidate.title === "string" && candidate.title.trim()
          ? candidate.title.trim()
          : shortcutHost(url),
      url,
    });
  }
  return shortcuts;
};

const sanitizeFramePadding = (value: unknown): FramePadding => {
  const frame = { ...defaultFramePadding };
  if (typeof value === "object" && value !== null)
    for (const side of FRAME_SIDES) {
      const raw = (value as Record<string, unknown>)[side];
      if (typeof raw === "number" && Number.isFinite(raw))
        frame[side] = Math.max(FRAME_PX_MIN, Math.min(FRAME_PX_MAX, Math.round(raw)));
    }
  return frame;
};

const sanitizeSidebarWidth = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value)
    ? clampSidebarWidth(value)
    : 240;

export async function loadUiPreferences(
  read: ReadPreferences | undefined
): Promise<UiPreferences> {
  if (!read) return defaultUiPreferences;
  // A failed read is not an empty store. Keep hydration blocked so the
  // caller cannot overwrite unread preferences with defaults.
  const raw = await read();
  try {
    if (!raw) return defaultUiPreferences;
    const value: unknown = JSON.parse(raw);
    if (
      typeof value === "object" &&
      value !== null &&
      typeof (value as UiPreferences).sidebarCollapsed === "boolean" &&
      ["lavender", "warm"].includes((value as UiPreferences).appearance)
    ) {
      // Stored preferences from before a field existed load with its default
      // rather than failing the whole restore.
      const prefs = value as UiPreferences;
      const customColor = normalizeCustomColor(prefs.customColor);
      const colorSource = ["appearance", "space", "custom"].includes(prefs.colorSource ?? "") &&
        (prefs.colorSource !== "custom" || customColor) ? prefs.colorSource : undefined;
      const phoneChromeLayout = normalizePhoneChromeLayout(prefs.phoneChromeLayout);
      // Reconstruct color fields: malformed optional values must not reach rendering.
      const { colorSource: _source, customColor: _color, spacePalettes: rawPalettes, phoneChromeLayout: _chrome, ...existing } = prefs;
      const spacePalettes = readSpacePalettes(rawPalettes);
      const siteSearches = sanitizeSiteSearches(prefs.siteSearches);
      return {
        ...existing,
        toolbarHidden: prefs.toolbarHidden === true,
        spaceRoutes: sanitizeSpaceRoutes(prefs.spaceRoutes),
        externalLinksInLittleArc: prefs.externalLinksInLittleArc !== false,
        colorMode: normalizeColorMode(prefs.colorMode),
        savedTheme: readThemePreset(prefs.savedTheme),
        language: normalizeLanguage(prefs.language),
        ...(spacePalettes ? { spacePalettes } : {}),
        ...(colorSource ? { colorSource } : {}),
        ...(customColor ? { customColor } : {}),
        ...(phoneChromeLayout ? { phoneChromeLayout } : {}),
        fullscreen: typeof prefs.fullscreen === "boolean" ? prefs.fullscreen : true,
        autoPictureInPicture:
          typeof prefs.autoPictureInPicture === "boolean"
            ? prefs.autoPictureInPicture
            : true,
        searchEngine: resolveSearchEngine(prefs.searchEngine, siteSearches),
        siteSearches,
        boosts: sanitizeBoosts(prefs.boosts),
        remoteSuggestions: prefs.remoteSuggestions === true,
        tabArchiveDays: archivePeriods.includes(prefs.tabArchiveDays) ? prefs.tabArchiveDays : 0,
        tabView: prefs.tabView === "list" ? "list" : "grid",
        newTabShortcuts: sanitizeNewTabShortcuts(prefs.newTabShortcuts),
        framePx: sanitizeFramePadding(prefs.framePx),
        sidebarWidth: sanitizeSidebarWidth(prefs.sidebarWidth),
        toolbar: readToolbar(prefs.toolbar),
        sidebarPanelId:
          typeof prefs.sidebarPanelId === "string" && prefs.sidebarPanelId
            ? prefs.sidebarPanelId
            : undefined,
        littleArcActiveTabId:
          typeof prefs.littleArcActiveTabId === "string" &&
          prefs.littleArcActiveTabId
            ? prefs.littleArcActiveTabId
            : undefined,
      };
    }
  } catch {
    // A corrupt preference file should never prevent the browser from opening.
  }
  return defaultUiPreferences;
}

export async function saveUiPreferences(
  save: SavePreferences | undefined,
  preferences: UiPreferences
): Promise<void> {
  if (save) await save(JSON.stringify(preferences));
}
