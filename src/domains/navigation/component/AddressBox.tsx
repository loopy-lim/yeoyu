import React, {
  forwardRef,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AccessibilityInfo,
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
  siteSearches?: SiteSearchEntry[];
  value?: string;
  autoFocus?: boolean;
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
  | { kind: "command"; command: ProductCommand }
  | { kind: "site"; url: string; label: string }
  | { kind: "siteHint"; keyword: string; label: string }
  | { kind: "page"; page: Suggestion };
const resultTitle = (result: Result) =>
  result.kind === "command" ? result.command.title
  : result.kind === "page" ? result.page.title || result.page.url
  : result.label;
const resultKey = (result: Result) =>
  result.kind === "command"
    ? `command:${result.command.id}`
    : result.kind === "site"
    ? `site:${result.url}`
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
      ].slice(0, 8),
    [query, props.suggestions, props.commands, props.onCommand, props.siteSearches]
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
    if (result?.kind === "command") {
      props.onCommand?.(result.command.id);
      return;
    }
    if (result?.kind === "page" && result.page.tabId && props.onOpenTab) {
      props.onOpenTab(result.page.tabId);
      return;
    }
    if (result?.kind === "site") {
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
    const highlightResult = (index: number) => {
      const result = results[index];
      if (index === currentHighlight) return;
      updateSelection(result ? resultKey(result) : null);
      if (result) AccessibilityInfo.announceForAccessibility(tr("address.resultSelected", {
        index: index + 1, total: results.length, title: resultTitle(result),
      }));
    };
    if (key === "ArrowDown") highlightResult(Math.min(currentHighlight + 1, results.length - 1));
    else if (key === "ArrowUp") highlightResult(currentHighlight - 1);
    else if (key === "Tab") {
      const highlighted = results[currentHighlight];
      if (highlighted?.kind === "siteHint") select(highlighted);
      else if (currentHighlight >= 0 || !enterSiteSearchMode())
        highlightResult(Math.min(currentHighlight + 1, results.length - 1));
    } else if (key === "ShiftTab") highlightResult(currentHighlight < 0 ? results.length - 1 : Math.max(0, currentHighlight - 1));
    else if (key === "Enter")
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
      <View className="flex-row items-center gap-xl px-xxl min-h-action-row rounded-tile bg-sunken border border-hairline">
        <ChromeIcon name="search" size={18} color={t.inkMuted} />
        <TextInput
          ref={setRefs}
          accessibilityLabel={tr("address.label")}
          maxFontSizeMultiplier={1.35}
          className="h-action-row flex-1 min-w-0 p-0 text-[15px] text-ink"
          value={query}
          onChangeText={(value) => {
            setQuery(value);
            updateSelection(null);
            scrollOffset.current = 0;
            resultsRef.current?.scrollTo({ y: 0, animated: false });
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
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
            const site = result.kind === "site" ? result : null;
            const siteHint = result.kind === "siteHint" ? result : null;
            const title = resultTitle(result);
            return (
              <Pressable
                key={resultKey(result)}
                accessibilityRole="button"
                accessibilityLabel={
                  command
                    ? title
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
                  "px-xxl py-md rounded-[8px] gap-xl border border-transparent active:bg-sunken",
                  highlight === index && "bg-sunken border-pane-focus"
                )}
              >
                {command ? (
                  <ChromeIcon name="chevronRight" size={16} />
                ) : siteHint ? (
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
