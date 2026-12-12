import { cleanup, effect, signal, type Accessor } from "nsh";
import { onHostEvent } from "@/shared/platform/lib/nshHost";
import { nshBrowserExtensions } from "@/shared/platform/lib/nshPlatform";

export interface ExtensionCatalogEntry {
  slug: string;
  id: string;
  name: string;
  description: string;
  sourceUrl: string;
}

export interface InstalledBrowserExtension {
  id: string;
  name: string;
  version: string;
  description: string;
  enabled: boolean;
  privateAllowed: boolean;
  disabledFlags: number;
  hasOptions: boolean;
  hasAction: boolean;
  actionEnabled: boolean;
  badge: string;
  badgeBackgroundColor: string;
  badgeTextColor: string;
  icon: string;
  permissions: string[];
  origins: string[];
  dataPermissions: string[];
  optionalPermissions: string[];
  optionalOrigins: string[];
  optionalDataPermissions: string[];
}

export interface BrowserExtensionsState {
  busy: boolean;
  catalog: ExtensionCatalogEntry[];
  extensions: InstalledBrowserExtension[];
}

export interface ExtensionSearchResult {
  slug: string;
  name: string;
  summary: string;
  guid?: string;
  iconUrl?: string;
}

export interface ExtensionTabRequest {
  id: number;
  action: "create" | "update" | "remove";
  url?: string;
  tabId?: string;
  active?: boolean;
}

function parseExtensionsState(raw: string): BrowserExtensionsState {
  try {
    const parsed = JSON.parse(raw) as Partial<BrowserExtensionsState>;
    return {
      busy: Boolean(parsed.busy),
      catalog: Array.isArray(parsed.catalog) ? parsed.catalog : [],
      extensions: Array.isArray(parsed.extensions) ? parsed.extensions : [],
    };
  } catch {
    return { busy: false, catalog: [], extensions: [] };
  }
}

export function createBrowserExtensions(options: {
  activeTabId: Accessor<string | null>;
  onTabRequest?: (req: ExtensionTabRequest) => Promise<boolean>;
  onError?: (message: string) => void;
}) {
  const state = signal<BrowserExtensionsState>({
    busy: false,
    catalog: [],
    extensions: [],
  });
  const searchResults = signal<ExtensionSearchResult[]>([]);
  const searching = signal(false);

  const refresh = async () => {
    try {
      const raw = await nshBrowserExtensions.list();
      state.set(parseExtensionsState(raw));
    } catch {
      // Ignore outside Android.
    }
  };

  effect(() => {
    nshBrowserExtensions.setActiveTab(options.activeTabId());
  });

  effect(() => {
    void refresh();
    const subs = [
      onHostEvent("BrowserExtensionsChanged", () => {
        void refresh();
      }),
      onHostEvent<{ error?: string }>("BrowserExtensionError", (ev) => {
        if (ev?.error) options.onError?.(ev.error);
      }),
      onHostEvent<ExtensionTabRequest>("BrowserExtensionTabRequest", (req) => {
        if (!req || typeof req.id !== "number" || !options.onTabRequest) return;
        void nshBrowserExtensions
          .claimTabRequest(req.id)
          .then(async (claimed) => {
            if (!claimed) return;
            let ok = false;
            try {
              ok = await options.onTabRequest!(req);
            } catch {
              ok = false;
            }
            nshBrowserExtensions.resolveTabRequest(req.id, ok);
          })
          .catch(() => undefined);
      }),
    ];
    cleanup(() => {
      for (const s of subs) s.remove();
    });
  });

  const install = async (slug: string) => {
    const raw = await nshBrowserExtensions.install(slug);
    state.set(parseExtensionsState(raw));
  };

  const search = async (query: string) => {
    searching.set(true);
    try {
      const raw = await nshBrowserExtensions.search(query);
      const parsed = JSON.parse(raw || "[]");
      searchResults.set(Array.isArray(parsed) ? (parsed as ExtensionSearchResult[]) : []);
    } finally {
      searching.set(false);
    }
  };

  const modify = async (
    id: string,
    operation: "enabled" | "private" | "update" | "remove",
    value: boolean
  ) => {
    const raw = await nshBrowserExtensions.modify(id, operation, value);
    state.set(parseExtensionsState(raw));
  };

  const revokeOptional = async (
    id: string,
    kind: "permission" | "origin" | "data",
    value: string
  ) => {
    const raw = await nshBrowserExtensions.revokeOptional(id, kind, value);
    state.set(parseExtensionsState(raw));
  };

  const openAction = async (id: string, x = 0, y = 0) => {
    await nshBrowserExtensions.openAction(id, x, y);
  };

  const openOptions = async (id: string) => {
    await nshBrowserExtensions.openOptions(id);
  };

  return {
    state,
    searchResults,
    searching,
    refresh,
    install,
    search,
    modify,
    revokeOptional,
    openAction,
    openOptions,
  };
}
