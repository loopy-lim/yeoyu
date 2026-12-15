import {
  effect,
  Image,
  signal,
  Scroll,
  Text,
  View,
  type Accessor,
  type InputRef,
} from "nsh";
import { Input } from "nsh/base";
import { favicons } from "@/domains/navigation/lib/favicons";
import {
  fetchSuggestions,
  suggestionRequest,
  suggestionScope,
  type SearchSuggestion,
} from "@/domains/navigation/query/remoteSuggestions";
import {
  normalizeInput,
  suggest,
  type Suggestion,
  type SuggestionSources,
} from "@/domains/navigation/query/suggestions";
import {
  NEW_TAB_SHORTCUT_MAX,
  normalizeShortcutUrl,
  shortcutId,
  type NewTabShortcut,
  type SearchEngine,
  type SiteSearchEntry,
} from "@/domains/settings/lib/uiPreferences";
import { sidebarAddressLabel } from "@/domains/workspaces/lib/sidebarModel";
import { nshPlatform } from "@/shared/platform/lib/nshPlatform";
import type { ContentContextRequest, FindResultState, SecurityState } from "../hooks/useBrowserWorkflows";
import { ChromeIcon } from "../ui/ChromeIcon";
import { useI18n } from "../ui/i18n";
import {
  ActionMenu,
  IconButton,
  ModalOverlay,
  DialogCard,
  DialogHeader,
  UiButton,
  type MenuItem,
} from "../ui/primitives";
import { useThemeAccessor } from "../ui/theme";

function hostInitial(url: string, title?: string): string {
  const clean = (title || "").trim();
  if (clean) return clean[0]!.toUpperCase();
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    return (host[0] || "W").toUpperCase();
  } catch {
    return "W";
  }
}

export function Favicon(props: {
  url: string;
  title?: string;
  size?: number;
  privateTab?: boolean;
}) {
  const theme = useThemeAccessor();
  const dataUri = signal<string | null>(null);
  const dim = () => props.size ?? 18;

  effect(() => {
    const url = props.url;
    if (!url || url.startsWith("about:") || props.privateTab) {
      dataUri.set(null);
      return;
    }
    let alive = true;
    const cached = favicons.peekForUrl(url);
    if (cached) {
      dataUri.set(cached);
      return;
    }
    favicons.attach(
      {
        read: (h) => nshPlatform.readFavicon(h),
        save: (h, d) => nshPlatform.saveFavicon(h, d),
        clear: (h) => nshPlatform.clearFavicon(h),
      },
      (targetUrl, init) => fetch(targetUrl, init)
    );
    void favicons
      .forUrl(url, { persist: !props.privateTab })
      .then((icon) => {
        if (alive) dataUri.set(icon);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  });

  return (
    <View
      style={{ width: dim(), height: dim() }}
      class="rounded-[5px] bg-fav-chip items-center justify-center overflow-hidden shrink-0"
    >
      <If
        when={dataUri()}
        else={
          <If
            when={props.privateTab}
            else={
              <Text class="text-micro font-bold text-ink-muted">
                {hostInitial(props.url, props.title)}
              </Text>
            }
          >
            <ChromeIcon name="private" size={Math.max(11, dim() - 5)} color={theme().inkMuted} />
          </If>
        }
      >
        {(src) => (
          <Image
            src={src()}
            style={{ width: dim(), height: dim() }}
            class="object-cover"
          />
        )}
      </If>
    </View>
  );
}

export function LoadBar(props: { loading: boolean; progress: number }) {
  const pct = () => Math.max(4, Math.min(100, props.progress || 10));
  return (
    <If when={props.loading}>
      <View class="h-[2px] w-full bg-transparent overflow-hidden">
        <View
          class="h-[2px] bg-accent"
          style={{ width: `${pct()}%` }}
        />
      </View>
    </If>
  );
}

export function AddressTrigger(props: {
  url: string;
  title?: string;
  loading?: boolean;
  privateTab?: boolean;
  security?: SecurityState;
  readerActive?: boolean;
  readerEligible?: boolean;
  onPress: () => void;
  onReload?: () => void;
  onToggleReader?: () => void;
  compact?: boolean;
  testID?: string;
}) {
  const theme = useThemeAccessor();
  const { t } = useI18n();
  const display = () => {
    const raw = props.url;
    if (!raw || raw === "about:blank") return t("address.placeholder");
    return sidebarAddressLabel(raw) || raw;
  };
  const isSecure = () =>
    props.security ? props.security.secure : props.url.startsWith("https://");

  return (
    <View
      testID={props.testID ?? "address-trigger"}
      role="button"
      accessibilityLabel={display()}
      onPress={props.onPress}
      class={`flex-row items-center gap-2 rounded-field bg-field-on-chrome border border-tile-border px-2.5 active:opacity-70 ${props.compact ? "h-[34px] flex-1" : "h-[34px]"}`}
    >
      <If
        when={props.privateTab}
        else={
          <ChromeIcon
            name={isSecure() ? "lock" : "search"}
            size={13}
            color={theme().inkFaint}
          />
        }
      >
        <ChromeIcon name="private" size={13} color={theme().accentStrong} />
      </If>
      <Text class="flex-1 text-body text-ink truncate">
        {display()}
      </Text>
      <If when={props.readerEligible || props.readerActive}>
        <IconButton
          label={t("chrome.readerMode")}
          icon="reader"
          size={26}
          iconSize={14}
          active={props.readerActive}
          onPress={() => props.onToggleReader?.()}
        />
      </If>
      <If when={props.onReload}>
        <IconButton
          label={props.loading ? t("chrome.stop") : t("chrome.reload")}
          icon={props.loading ? "close" : "reload"}
          size={26}
          iconSize={14}
          onPress={() => props.onReload?.()}
        />
      </If>
    </View>
  );
}

export function AddressBox(props: {
  open: boolean;
  initialValue: string;
  searchEngine: SearchEngine;
  siteSearches: readonly SiteSearchEntry[];
  remoteSuggestions: boolean;
  activeTab: { id: string; private?: boolean } | null;
  sources: Accessor<SuggestionSources>;
  onSubmitUrl: (url: string) => void;
  onSelectTab: (tabId: string) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const theme = useThemeAccessor();
  const value = signal("");
  const remote = signal<SearchSuggestion[]>([]);
  let inputRef: InputRef | undefined;

  effect(() => {
    if (props.open) {
      value.set(props.initialValue === "about:blank" ? "" : props.initialValue);
      remote.set([]);
      nshPlatform.setAddressInputActive?.(true);
      setTimeout(() => {
        inputRef?.focus();
        nshPlatform.ensureAddressImeSession?.();
      }, 20);
    } else {
      nshPlatform.setAddressInputActive?.(false);
    }
  });

  effect(() => {
    const query = value().trim();
    if (!props.open || !query) {
      remote.set([]);
      return;
    }
    const scope = suggestionScope(props.remoteSuggestions, props.activeTab);
    const req = scope
      ? suggestionRequest(props.searchEngine, query, props.siteSearches)
      : undefined;
    if (!req) {
      remote.set([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void fetchSuggestions(req, controller.signal)
        .then((items) => {
          if (!controller.signal.aborted) remote.set(items);
        })
        .catch(() => undefined);
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  });

  const localItems = (): Suggestion[] => suggest(value(), props.sources());

  const commit = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const url = normalizeInput(trimmed, props.searchEngine, props.siteSearches);
    props.onClose();
    props.onSubmitUrl(url);
  };

  return (
    <ModalOverlay open={props.open} onClose={props.onClose}>
      <DialogCard variant="appDialog" class="gap-3">
        <View class="flex-row items-center gap-2 rounded-field bg-sunken border border-hairline px-3 h-[44px]">
          <ChromeIcon name="search" size={16} color={theme().inkFaint} />
          <Input
            ref={(node) => {
              inputRef = node;
            }}
            testID="address-input"
            value={value()}
            placeholder={t("address.placeholder")}
            keyboardType="url"
            returnKeyType="go"
            autoCapitalize="none"
            autoCorrect={false}
            selectTextOnFocus
            onChange={({ value: next }) => value.set(next)}
            onSubmit={() => commit(value())}
            class="flex-1 text-input text-ink bg-transparent"
          />
          <If when={value().length > 0}>
            <IconButton
              label={t("common.clear")}
              icon="close"
              size={28}
              iconSize={14}
              onPress={() => value.set("")}
            />
          </If>
        </View>

        <Scroll class="max-h-[340px]" contentClass="gap-1">
          <Each of={localItems()} key={(item) => `${item.source}:${item.tabId ?? item.url}`}>
            {(item) => (
              <View
                role="button"
                onPress={() => {
                  const s = item();
                  props.onClose();
                  if ((s.source === "tab" || s.source === "favorite") && s.tabId) {
                    props.onSelectTab(s.tabId);
                  } else {
                    props.onSubmitUrl(s.url);
                  }
                }}
                class="min-h-[44px] px-3 py-2 rounded-control flex-row items-center gap-2.5 bg-transparent active:bg-sunken"
              >
                <Favicon url={item().url} title={item().title} size={18} />
                <View class="flex-1">
                  <Text class="text-body font-medium text-ink truncate">
                    {item().title || item().url}
                  </Text>
                  <Text class="text-small text-ink-faint truncate">
                    {item().url}
                  </Text>
                </View>
                <Text class="text-micro font-semibold text-ink-faint uppercase">
                  {item().source}
                </Text>
              </View>
            )}
          </Each>

          <Each of={remote()} key={(item) => `${item.provider}:${item.label}`}>
            {(item) => (
              <View
                role="button"
                onPress={() => {
                  const s = item();
                  props.onClose();
                  props.onSubmitUrl(s.url);
                }}
                class="min-h-[42px] px-3 py-2 rounded-control flex-row items-center gap-2.5 bg-transparent active:bg-sunken"
              >
                <ChromeIcon name="search" size={14} color={theme().inkFaint} />
                <Text class="flex-1 text-body text-ink truncate">
                  {item().label}
                </Text>
                <Text class="text-micro text-ink-faint">{item().provider}</Text>
              </View>
            )}
          </Each>
        </Scroll>
      </DialogCard>
    </ModalOverlay>
  );
}

export function FindBar(props: {
  open: boolean;
  tabId: string | null;
  result: FindResultState | null;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const query = signal("");
  let inputRef: InputRef | undefined;

  effect(() => {
    if (props.open) {
      setTimeout(() => inputRef?.focus(), 20);
    } else if (props.tabId) {
      nshPlatform.findClose(props.tabId);
    }
  });

  const search = (backward: boolean) => {
    const id = props.tabId;
    const text = query().trim();
    if (!id || !text) return;
    nshPlatform.findInPage(id, text, backward);
  };

  const countLabel = () => {
    const r = props.result;
    if (!r || r.tabId !== props.tabId || !query().trim()) return "";
    return `${r.current}/${r.total}`;
  };

  return (
    <If when={props.open}>
      <View class="absolute top-3 right-3 z-30 flex-row items-center gap-1.5 rounded-field bg-surface-elevated border border-hairline shadow-find-bar px-2.5 py-1.5 w-[320px] max-w-[92%]">
        <Input
          ref={(node) => {
            inputRef = node;
          }}
          testID="find-input"
          value={query()}
          placeholder={t("find.inPage")}
          returnKeyType="search"
          onChange={({ value }) => {
            query.set(value);
            if (props.tabId) {
              if (value.trim()) nshPlatform.findInPage(props.tabId, value.trim(), false);
              else nshPlatform.findClose(props.tabId);
            }
          }}
          onSubmit={() => search(false)}
          class="flex-1 h-[32px] text-body text-ink bg-sunken rounded-[7px] px-2"
        />
        <If when={countLabel().length > 0}>
          <Text class="text-small text-ink-muted px-1">{countLabel()}</Text>
        </If>
        <IconButton
          label={t("find.previous")}
          icon="chevronUp"
          size={30}
          iconSize={14}
          onPress={() => search(true)}
        />
        <IconButton
          label={t("find.next")}
          icon="chevronDown"
          size={30}
          iconSize={14}
          onPress={() => search(false)}
        />
        <IconButton
          label={t("common.close")}
          icon="close"
          size={30}
          iconSize={14}
          onPress={() => {
            if (props.tabId) nshPlatform.findClose(props.tabId);
            props.onClose();
          }}
        />
      </View>
    </If>
  );
}

export function NewTabPage(props: {
  shortcuts: readonly NewTabShortcut[];
  onNavigate: (url: string) => void;
  onOpenAddress: () => void;
  onChangeShortcuts: (next: NewTabShortcut[]) => void;
}) {
  const { t } = useI18n();
  const theme = useThemeAccessor();
  const editing = signal(false);
  const adding = signal(false);
  const titleDraft = signal("");
  const urlDraft = signal("");
  const formError = signal("");
  const now = signal(new Date());

  effect(() => {
    const id = setInterval(() => now.set(new Date()), 30_000);
    return () => clearInterval(id);
  });

  const timeText = () => {
    const d = now();
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
  };

  const dateText = () => now().toLocaleDateString();

  const submitShortcut = () => {
    const normalized = normalizeShortcutUrl(urlDraft());
    if (!normalized) {
      formError.set(t("chrome.shortcutUrlInvalid"));
      return;
    }
    const id = shortcutId(normalized);
    if (props.shortcuts.some((s) => s.id === id)) {
      formError.set(t("chrome.shortcutDuplicate"));
      return;
    }
    const label = titleDraft().trim() || sidebarAddressLabel(normalized) || normalized;
    props.onChangeShortcuts([
      ...props.shortcuts.slice(0, NEW_TAB_SHORTCUT_MAX - 1),
      { id, title: label, url: normalized },
    ]);
    titleDraft.set("");
    urlDraft.set("");
    formError.set("");
    adding.set(false);
  };

  return (
    <View class="absolute inset-0 items-center justify-center bg-canvas px-4">
      <View class="w-full max-w-[500px] gap-5">
        <View class="items-center gap-1">
          <Text testID="new-tab-clock" class="text-[32px] leading-[38px] font-medium text-ink">
            {timeText()}
          </Text>
          <Text class="text-body-plus text-ink-muted">{dateText()}</Text>
        </View>

        <View
          role="button"
          testID="new-tab-search-bar"
          onPress={props.onOpenAddress}
          class="h-[46px] rounded-field bg-surface-elevated border border-hairline px-3.5 flex-row items-center gap-2.5 active:opacity-75"
        >
          <ChromeIcon name="search" size={16} color={theme().inkFaint} />
          <Text class="flex-1 text-input text-ink-faint">
            {t("address.placeholder")}
          </Text>
        </View>

        <View class="gap-2.5">
          <View class="flex-row items-center gap-2">
            <Text class="flex-1 text-small font-semibold tracking-wider text-ink-faint">
              {t("chrome.shortcuts")}
            </Text>
            <If when={props.shortcuts.length > 0}>
              <UiButton
                label={editing() ? t("chrome.shortcutDone") : t("chrome.shortcutEdit")}
                variant="ghost"
                onPress={() => editing.update((v) => !v)}
              />
            </If>
            <If when={props.shortcuts.length < NEW_TAB_SHORTCUT_MAX}>
              <UiButton
                label={t("chrome.addShortcut")}
                icon="plus"
                onPress={() => {
                  adding.update((v) => !v);
                  formError.set("");
                }}
              />
            </If>
          </View>

          <If when={props.shortcuts.length === 0 && !adding()}>
            <Text class="text-body text-ink-muted">
              {t("chrome.newTabShortcutHint")}
            </Text>
          </If>

          <If when={adding()}>
            <View class="rounded-tile bg-surface-elevated border border-hairline p-3 gap-2">
              <Input
                value={titleDraft()}
                placeholder={t("chrome.shortcutTitle")}
                onChange={({ value }) => titleDraft.set(value)}
                class="h-[38px] rounded-control bg-sunken px-3 text-body text-ink"
              />
              <Input
                value={urlDraft()}
                placeholder="https://"
                keyboardType="url"
                autoCapitalize="none"
                autoCorrect={false}
                onChange={({ value }) => urlDraft.set(value)}
                onSubmit={submitShortcut}
                class="h-[38px] rounded-control bg-sunken px-3 text-body text-ink"
              />
              <If when={formError().length > 0}>
                <Text class="text-small text-error-ink">{formError()}</Text>
              </If>
              <View class="flex-row justify-end gap-2">
                <UiButton
                  label={t("common.cancel")}
                  variant="ghost"
                  onPress={() => adding.set(false)}
                />
                <UiButton
                  label={t("common.save")}
                  variant="primary"
                  onPress={submitShortcut}
                />
              </View>
            </View>
          </If>

          <View class="flex-row flex-wrap gap-2">
            <Each of={props.shortcuts} key={(s) => s.id}>
              {(item) => (
                <View
                  role="button"
                  onPress={() => {
                    if (!editing()) props.onNavigate(item().url);
                  }}
                  class="w-[48%] min-h-[44px] px-2.5 rounded-control bg-surface-elevated border border-hairline flex-row items-center gap-2 active:bg-sunken"
                >
                  <Favicon url={item().url} title={item().title} size={20} />
                  <Text class="flex-1 text-body font-medium text-ink truncate">
                    {item().title}
                  </Text>
                  <If when={editing()}>
                    <IconButton
                      label={t("keyboard.remove")}
                      icon="close"
                      size={24}
                      iconSize={12}
                      onPress={() =>
                        props.onChangeShortcuts(
                          props.shortcuts.filter((s) => s.id !== item().id)
                        )
                      }
                    />
                  </If>
                </View>
              )}
            </Each>
          </View>
        </View>
      </View>
    </View>
  );
}

export function BrowserContentMenu(props: {
  request: ContentContextRequest | null;
  onClose: () => void;
  onError: (message: string) => void;
  onOpenNewTab: (tabId: string, url: string, privateTab: boolean) => void;
  onOpenSplit: (tabId: string, url: string) => void;
  onPreview: (tabId: string, url: string) => void;
  onDownload: (tabId: string, url: string) => void;
}) {
  const { t } = useI18n();

  const items = (): MenuItem[] => {
    const req = props.request;
    if (!req) return [];
    const list: MenuItem[] = [];
    const link = req.linkUri ?? req.linkUrl;
    const img = req.imageUri ?? req.imageUrl;
    const consume = (target: "link" | "image", action: (url: string) => void | Promise<unknown>) => () => {
      void nshPlatform.consumeContentContext(req.requestId, target).then(url => {
        if (url) return action(url);
      }).catch(error => props.onError(String(error)));
    };
    if (link) {
      list.push(
        {
          id: "open-tab",
          label: t("content.open", { target: "link" }),
          icon: "plus",
          onPress: consume("link", url => props.onOpenNewTab(req.tabId, url, false)),
        },
        {
          id: "open-private",
          label: t("content.privateOpen"),
          icon: "private",
          onPress: consume("link", url => props.onOpenNewTab(req.tabId, url, true)),
        },
        {
          id: "preview",
          label: t("content.preview"),
          onPress: consume("link", url => props.onPreview(req.tabId, url)),
        },
        {
          id: "open-split",
          label: t("content.split"),
          icon: "split",
          onPress: consume("link", url => props.onOpenSplit(req.tabId, url)),
        },
        {
          id: "copy-link",
          label: t("content.copy", { target: "link" }),
          icon: "copy",
          onPress: consume("link", url => nshPlatform.copyToClipboard(url)),
        },
        {
          id: "share-link",
          label: t("content.share", { target: "link" }),
          icon: "external",
          onPress: consume("link", url => nshPlatform.shareUrl(url)),
        },
        {
          id: "download-link",
          label: t("content.download", { target: "link" }),
          icon: "download",
          onPress: consume("link", url => props.onDownload(req.tabId, url)),
        }
      );
    }
    if (img) {
      list.push(
        {
          id: "open-image",
          label: t("content.open", { target: "image" }),
          icon: "external",
          dividerBefore: list.length > 0,
          onPress: consume("image", url => props.onOpenNewTab(req.tabId, url, false)),
        },
        {
          id: "download-image",
          label: t("content.download", { target: "image" }),
          icon: "download",
          onPress: consume("image", url => props.onDownload(req.tabId, url)),
        }
      );
    }
    return list;
  };

  return (
    <ActionMenu
      open={Boolean(props.request)}
      title={
        props.request?.title ||
        props.request?.linkUri ||
        props.request?.linkUrl ||
        props.request?.imageUri ||
        props.request?.imageUrl ||
        ""
      }
      items={items()}
      onClose={props.onClose}
    />
  );
}

export function PhoneBottomBar(props: {
  url: string;
  loading: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  privateTab: boolean;
  tabCount: number;
  onBack: () => void;
  onForward: () => void;
  onAddressPress: () => void;
  onReload: () => void;
  onOpenTabs: () => void;
  onOpenSidebar: () => void;
}) {
  const { t } = useI18n();
  return (
    <View class="h-(--spacing-toolbar) px-2.5 gap-1.5 flex-row items-center border-t border-hairline bg-surface-elevated">
      <IconButton
        label={t("common.back")}
        icon="back"
        disabled={!props.canGoBack}
        onPress={props.onBack}
      />
      <IconButton
        label={t("chrome.forward")}
        icon="forward"
        disabled={!props.canGoForward}
        onPress={props.onForward}
      />
      <AddressTrigger
        compact
        url={props.url}
        loading={props.loading}
        privateTab={props.privateTab}
        onPress={props.onAddressPress}
        onReload={props.onReload}
      />
      <View
        role="button"
        testID="phone-tabs-btn"
        accessibilityLabel={t("tabs.view")}
        onPress={props.onOpenTabs}
        class="h-[34px] min-w-[34px] px-2 rounded-[8px] border border-hairline items-center justify-center active:opacity-60"
      >
        <Text class="text-small font-bold text-ink">{props.tabCount}</Text>
      </View>
      <IconButton
        label={t("appearance.sidebar")}
        icon="sidebar"
        onPress={props.onOpenSidebar}
      />
    </View>
  );
}
