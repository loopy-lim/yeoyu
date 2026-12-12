import React, {
  forwardRef,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AppState,
  DeviceEventEmitter,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { Favicon } from "@/domains/navigation/component/Favicon";
import { ChromeIcon } from "@/shared/ui/component/ChromeIcon";
import { josaRo } from "@/shared/i18n/lib/i18n";
import {
  matchSiteSearchKeyword,
  normalizeInput,
  resolveSiteSearch,
  suggest,
  type SearchEngineId,
  type Suggestion,
} from "@/domains/navigation/query/suggestions";
import { fetchSuggestions, suggestionRequest, type SearchSuggestion } from "@/domains/navigation/query/remoteSuggestions";
import type { SiteSearchEntry } from "@/domains/settings/lib/uiPreferences";
import { matchingCommands, type ProductCommand } from "@/domains/settings/lib/commandRegistry";
import type { HistoryEntry } from "@/domains/navigation/lib/history";
import { platform } from "@/shared/platform/lib/platform";
import { cn } from "@/shared/ui/lib/cn";
import { rowVariants, textVariants } from "@/shared/ui/lib/variants";
import { useTheme } from "@/shared/ui/lib/themeContext";
import { useI18n } from "@/shared/i18n/component/i18nContext";

interface Props {
  engine: SearchEngineId;
  remoteScope?: string;
  siteSearches?: SiteSearchEntry[];
  value?: string;
  autoFocus?: boolean;
  onPaper?: boolean;
  placeholder?: string;
  reducedMotion?: boolean;
  softInput?: boolean;
  suggestions: {
    favorites: { id?: string; url: string; title: string }[];
    bookmarks: { url: string; title: string }[];
    tabs: { id?: string; url: string; title: string }[];
    history: HistoryEntry[];
  };
  commands?: ProductCommand[];
  onCommand?: (id: string) => void;
  onOpenTab?: (id: string) => void;
  onDismiss?: () => void;
  onSubmit: (url: string) => void;
}

type Result =
  | SearchSuggestion
  | { kind: "command"; command: ProductCommand }
  | { kind: "site"; url: string; label: string }
  | { kind: "siteHint"; keyword: string; label: string }
  | { kind: "page"; page: Suggestion };
const resultKey = (result: Result) =>
  result.kind === "command"
    ? `command:${result.command.id}`
    : result.kind === "site" || result.kind === "remote"
    ? `${result.kind}:${result.url}`
    : result.kind === "siteHint"
    ? `siteHint:${result.keyword}`
    : `page:${result.page.source}:${result.page.url}`;

/** URL/search, existing tabs and product commands share one keyboard selection model. */
export const AddressBox = forwardRef<
  React.ComponentRef<typeof TextInput>,
  Props
>((props, ref) => {
  const t = useTheme();
  const { tr } = useI18n();
  const [query, setQuery] = useState(props.value ?? "");
  const [focused, setFocused] = useState(false);
  const [typedIn, setTypedIn] = useState<string>();
  const [remote, setRemote] = useState<SearchSuggestion[]>([]);
  const request = useMemo(
    () => focused && typedIn && typedIn === props.remoteScope
      ? suggestionRequest(props.engine, query, props.siteSearches)
      : undefined,
    [focused, typedIn, props.remoteScope, props.engine, query, props.siteSearches]
  );
  useLayoutEffect(() => {
    setRemote([]);
    if (!request) return;
    const controller = new AbortController();
    const delay = setTimeout(() => {
      void fetchSuggestions(request, controller.signal).then((rows) => {
        if (!controller.signal.aborted) setRemote(rows);
      }).catch(() => {});
    }, 300);
    const timeout = setTimeout(() => controller.abort(), 4000);
    return () => {
      clearTimeout(delay);
      clearTimeout(timeout);
      controller.abort();
    };
  }, [request]);
  const [highlightedKey, setHighlightedKey] = useState<string | null>(null);
  // Native key events can arrive together before React commits a render.
  const selectedKey = useRef<string | null>(null);
  const updateSelection = (key: string | null) => {
    selectedKey.current = key;
    setHighlightedKey(key);
  };
  const inputRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const resultsRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const rowBounds = useRef(new Map<string, { y: number; height: number }>());
  const viewportHeight = useRef(0);
  const scrollOffset = useRef(0);
  const setRefs = (instance: React.ComponentRef<typeof TextInput> | null) => {
    inputRef.current = instance;
    if (typeof ref === "function") ref(instance);
    else if (ref) ref.current = instance;
  };
  useEffect(() => {
    if (props.autoFocus) inputRef.current?.focus();
  }, [props.autoFocus]);
  useEffect(() => {
    if (props.value !== undefined) setQuery(props.value);
  }, [props.value]);
  useLayoutEffect(() => setTypedIn(undefined), [props.remoteScope, props.value]);
  const results = useMemo<Result[]>(
    () =>
      [
        ...(props.onCommand
          ? matchingCommands(query, props.commands ?? []).map((command) => ({
              kind: "command" as const,
              command,
            }))
          : []),
        ...(() => {
          const siteQuery = query.trim();
          const siteUrl = resolveSiteSearch(siteQuery, props.siteSearches ?? []);
          const keyword = siteQuery.split(/\s+/)[0]?.toLowerCase() ?? "";
          const siteEntry =
            !siteUrl || !keyword
              ? null
              : (props.siteSearches ?? []).find(
                  (candidate) => candidate.keyword === keyword
                );
          if (siteUrl && siteEntry)
            return [
              { kind: "site" as const, url: siteUrl, label: siteEntry.label },
            ];
          const hint = matchSiteSearchKeyword(
            siteQuery,
            props.siteSearches ?? []
          );
          return hint
            ? [
                {
                  kind: "siteHint" as const,
                  keyword: hint.keyword,
                  label: hint.label,
                },
              ]
            : [];
        })(),
        ...suggest(query, props.suggestions).map((page) => ({
          kind: "page" as const,
          page,
        })),
        ...remote,
      ].slice(0, 8),
    [query, props.suggestions, props.commands, props.onCommand, props.siteSearches, remote]
  );
  const visible = focused && results.length > 0;
  const highlight = results.findIndex(
    (result) => resultKey(result) === highlightedKey
  );
  const revealSelection = (index: number) => {
    const result = results[index];
    const bounds = result && rowBounds.current.get(resultKey(result));
    const height = viewportHeight.current;
    if (!bounds || height <= 0) return;
    const top = scrollOffset.current;
    const bottom = bounds.y + bounds.height;
    const next =
      bounds.y < top ? bounds.y : bottom > top + height ? bottom - height : top;
    if (next === top) return;
    scrollOffset.current = Math.max(0, next);
    resultsRef.current?.scrollTo({
      y: scrollOffset.current,
      animated: !props.reducedMotion,
    });
  };
  useLayoutEffect(() => {
    const retained = new Set(results.map(resultKey));
    for (const key of rowBounds.current.keys()) {
      if (!retained.has(key)) rowBounds.current.delete(key);
    }
  }, [results]);
  useLayoutEffect(() => {
    if (!visible) {
      rowBounds.current.clear();
      viewportHeight.current = 0;
      scrollOffset.current = 0;
    }
  }, [visible]);
  useEffect(() => {
    if (visible) revealSelection(highlight);
  }, [highlight, visible, results]);
  const select = (result?: Result) => {
    setTypedIn(undefined);
    if (result?.kind === "command") {
      props.onCommand?.(result.command.id);
      return;
    }
    if (result?.kind === "page" && result.page.tabId && props.onOpenTab) {
      props.onOpenTab(result.page.tabId);
      return;
    }
    if (result?.kind === "site" || result?.kind === "remote") {
      props.onSubmit(result.url);
      return;
    }
    if (result?.kind === "siteHint") {
      setQuery(`${result.keyword} `);
      updateSelection(null);
      return;
    }
    const url = normalizeInput(
      result?.kind === "page" ? result.page.url : query,
      props.engine,
      props.siteSearches
    );
    if (url) props.onSubmit(url);
  };
  const enterSiteSearchMode = () => {
    const entry = matchSiteSearchKeyword(query, props.siteSearches ?? []);
    if (!entry) return false;
    setQuery(`${entry.keyword} `);
    updateSelection(null);
    return true;
  };
  const onKey = (key: string) => {
    const currentHighlight = results.findIndex(
      (result) => resultKey(result) === selectedKey.current
    );
    if (key === "ArrowDown")
      updateSelection(
        results[Math.min(currentHighlight + 1, results.length - 1)]
          ? resultKey(
              results[Math.min(currentHighlight + 1, results.length - 1)]
            )
          : null
      );
    else if (key === "ArrowUp")
      updateSelection(
        currentHighlight > 0 ? resultKey(results[currentHighlight - 1]) : null
      );
    else if (key === "Tab") {
      if (currentHighlight >= 0) {
        const highlighted = results[currentHighlight];
        if (highlighted?.kind === "siteHint") {
          select(highlighted);
          return;
        }
      }
      enterSiteSearchMode();
    } else if (key === "Enter")
      select(currentHighlight >= 0 ? results[currentHighlight] : undefined);
    else if (key === "Escape") props.onDismiss?.();
  };
  const keyHandler = useRef(onKey);
  useLayoutEffect(() => {
    keyHandler.current = onKey;
  });
  useEffect(() => {
    if (!focused) return;
    const subscription = DeviceEventEmitter.addListener(
      "BrowserInputKey",
      (event: { key: string }) => keyHandler.current(event.key)
    );
    return () => subscription.remove();
  }, [focused]);
  useEffect(() => {
    const enable = () => {
      platform?.setAddressInputActive?.(focused);
      // Keyboard-invoked editors suppress the soft keyboard, which also
      // skips the IME start request hardware composition needs (Korean).
      if (focused && props.softInput === false)
        platform?.ensureAddressImeSession?.();
    };
    enable();
    const focusSubscription = DeviceEventEmitter.addListener(
      "BrowserWindowFocus",
      (event: { focused: boolean }) => {
        if (event.focused) enable();
        else setTypedIn(undefined);
      }
    );
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") enable();
      else platform?.setAddressInputActive?.(false);
    });
    return () => {
      focusSubscription.remove();
      subscription.remove();
      platform?.setAddressInputActive?.(false);
    };
  }, [focused]);
  return (
    <View className="self-stretch min-h-0 shrink">
      <View
        className={cn(
          "flex-row items-center gap-xl px-xxl min-h-action-row rounded-tile border",
          props.onPaper ? "bg-field-on-chrome" : "bg-surface-elevated",
          focused ? "border-accent-strong" : props.onPaper ? "border-tile-border border-t-pill" : "border-hairline"
        )}
      >
        <ChromeIcon name="search" size={18} color={focused ? t.accentStrong : t.inkMuted} />
        <TextInput
          ref={setRefs}
          accessibilityLabel={tr("address.label")}
          maxFontSizeMultiplier={1.35}
          className="h-action-row flex-1 min-w-0 p-0 text-[15px] text-ink"
          value={query}
          onChangeText={(value) => {
            setTypedIn(props.remoteScope);
            setQuery(value);
            updateSelection(null);
            scrollOffset.current = 0;
            resultsRef.current?.scrollTo({ y: 0, animated: false });
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => { setFocused(false); setTypedIn(undefined); }}
          autoCapitalize="none"
          autoCorrect={false}
          disableFullscreenUI
          keyboardType="url"
          returnKeyType="go"
          showSoftInputOnFocus={props.softInput !== false}
          selectTextOnFocus
          placeholder={props.placeholder ?? tr("address.placeholder")}
          placeholderTextColor={t.inkMuted}
          onSubmitEditing={() => onKey("Enter")}
          onKeyPress={({ nativeEvent }) => {
            if (nativeEvent.key !== "Enter") onKey(nativeEvent.key);
          }}
        />
      </View>
      {visible && (
        <ScrollView
          ref={resultsRef}
          keyboardShouldPersistTaps="always"
          className="max-h-[340px] mt-md shrink"
          onLayout={({ nativeEvent }) => {
            viewportHeight.current = nativeEvent.layout.height;
            revealSelection(highlight);
          }}
          onScroll={({ nativeEvent }) => {
            scrollOffset.current = nativeEvent.contentOffset.y;
          }}
          scrollEventThrottle={16}
        >
          {results.map((result, index) => {
            const command = result.kind === "command" ? result.command : null;
            const page = result.kind === "page" ? result.page : null;
            const search = result.kind === "remote" ? result : null;
            const site = result.kind === "site" ? result : null;
            const siteHint = result.kind === "siteHint" ? result : null;
            const title =
              command?.title ??
              search?.label ??
              site?.label ??
              siteHint?.label ??
              page?.title ??
              "";
            return (
              <Pressable
                key={resultKey(result)}
                accessibilityRole="button"
                accessibilityLabel={
                  command
                    ? title
                    : search
                    ? tr("address.searchWith", { provider: search.provider, title })
                    : siteHint
                    ? tr("address.siteSearchHint", {
                        label: title,
                        keyword: siteHint.keyword,
                      })
                    : tr("address.go", { title, ro: josaRo(title) })
                }
                accessibilityState={{ selected: highlight === index }}
                onPress={() => select(result)}
                onLayout={({ nativeEvent }) => {
                  rowBounds.current.set(resultKey(result), nativeEvent.layout);
                  if (index === highlight) revealSelection(index);
                }}
                className={cn(
                  rowVariants({ density: "bookmark" }),
                  "px-xxl py-md rounded-[8px] gap-xl active:bg-sunken",
                  highlight === index && "bg-sunken"
                )}
              >
                {command ? (
                  <ChromeIcon name="chevronRight" size={16} />
                ) : siteHint || search ? (
                  <ChromeIcon name="search" size={16} color={t.inkMuted} />
                ) : (
                  <Favicon
                    url={site?.url ?? page!.url}
                    fallback={title.slice(0, 1)}
                    size={16}
                    radius={4}
                  />
                )}
                <View className="flex-1 min-w-0">
                  <Text
                    numberOfLines={1}
                    maxFontSizeMultiplier={1.35}
                    className={textVariants({ size: "bodyPlus" })}
                  >
                    {title}
                  </Text>
                  {siteHint && (
                    <Text
                      numberOfLines={1}
                      maxFontSizeMultiplier={1.35}
                      className={textVariants({ tone: "muted" })}
                    >
                      {tr("address.siteSearchTab", {
                        keyword: siteHint.keyword,
                      })}
                    </Text>
                  )}
                  {search && (
                    <Text className={textVariants({ tone: "muted" })}>{search.provider}</Text>
                  )}
                  {page && (
                    <Text
                      numberOfLines={1}
                      maxFontSizeMultiplier={1.35}
                      className={textVariants({ tone: "muted" })}
                    >
                      {page.tabId ? tr("address.switchTab") : page.url}
                    </Text>
                  )}
                </View>
                {highlight === index && (
                  <Text className={textVariants({ tone: "muted" })}>↵</Text>
                )}
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
});
