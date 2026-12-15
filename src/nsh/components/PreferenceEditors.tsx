import { signal, Text, View } from "nsh";
import { Input } from "nsh/base";
import { SITE_SEARCH_KEYWORD_PATTERN, SITE_SEARCH_MAX_ENTRIES, validSearchTemplate,
  type UiPreferenceAction, type UiPreferences } from "@/domains/settings/lib/uiPreferences";
import type { ToolbarControl } from "@/domains/settings/lib/toolbar";
import { HapticSwitch, IconButton, UiButton } from "../ui/primitives";
import { useI18n } from "../ui/i18n";

interface Props {
  ui: UiPreferences;
  update: (action: UiPreferenceAction) => void;
}

export function SiteSearchEditor(props: Props) {
  const { t } = useI18n();
  const keyword = signal("");
  const label = signal("");
  const template = signal("");
  const editing = signal<string | null>(null);
  const error = signal("");
  const clear = () => {
    keyword.set(""); label.set(""); template.set(""); editing.set(null); error.set("");
  };
  const save = () => {
    const key = keyword().trim().toLowerCase();
    const entries = props.ui.siteSearches;
    if (!SITE_SEARCH_KEYWORD_PATTERN.test(key)) return error.set(t("browsing.siteSearchError_keyword"));
    if (entries.some(item => item.keyword === key && item.id !== editing())) return error.set(t("browsing.siteSearchError_duplicate"));
    if (!validSearchTemplate(template().trim())) return error.set(t("browsing.siteSearchError_template"));
    if (!editing() && entries.length >= SITE_SEARCH_MAX_ENTRIES) return error.set(t("browsing.siteSearchError_limit"));
    const entry = { id: editing() ?? `search-${Date.now()}`, keyword: key, label: label().trim() || key, urlTemplate: template().trim() };
    props.update({ type: "setSiteSearches", siteSearches: editing()
      ? entries.map(item => item.id === editing() ? entry : item) : [...entries, entry] });
    clear();
  };
  const field = "h-[38px] rounded-control bg-sunken px-3 text-body text-ink border border-hairline";
  return (
    <View class="gap-2">
      <Text class="text-body-plus font-semibold text-ink">{t("browsing.siteSearch")}</Text>
      <Text class="text-small text-ink-muted">{t("browsing.siteSearchHelp")}</Text>
      <Each of={props.ui.siteSearches} key={item => item.id}>
        {item => (
          <View class="flex-row items-center gap-2">
            <View role="button" class="flex-1" onPress={() => {
              editing.set(item().id); keyword.set(item().keyword); label.set(item().label); template.set(item().urlTemplate); error.set("");
            }}>
              <Text class="text-body text-ink">{item().keyword} · {item().label}</Text>
              <Text class="text-small text-ink-muted truncate">{item().urlTemplate}</Text>
            </View>
            <IconButton icon="close" label={t("browsing.siteSearchRemove", { keyword: item().keyword })} onPress={() => {
              if (editing() === item().id) clear();
              props.update({ type: "setSiteSearches", siteSearches: props.ui.siteSearches.filter(entry => entry.id !== item().id) });
            }} />
          </View>
        )}
      </Each>
      <Input class={field} testID="site-keyword" placeholder={t("browsing.siteSearchKeyword")} value={keyword()} onChange={({ value }) => keyword.set(value)} />
      <Input class={field} placeholder={t("browsing.siteSearchLabel")} value={label()} onChange={({ value }) => label.set(value)} />
      <Input class={field} testID="site-template" placeholder={t("browsing.siteSearchTemplate")} value={template()} onChange={({ value }) => template.set(value)} />
      <Text class="text-small text-ink-muted">{t("browsing.siteSearchTemplateHelp")}</Text>
      <If when={error()}><Text class="text-body text-error-ink">{error()}</Text></If>
      <UiButton testID="site-save" label={t(editing() ? "common.save" : "browsing.siteSearchAdd")} onPress={save} />
      <If when={editing()}><UiButton label={t("common.cancel")} onPress={clear} /></If>
    </View>
  );
}

const titles = {
  back: "command.back", forward: "command.forward", reload: "command.reload",
  address: "command.editAddress", extensions: "category.extensions", split: "chrome.split",
} as const;

export function ToolbarEditor(props: Props) {
  const { t } = useI18n();
  const move = (id: ToolbarControl, delta: number) => {
    const toolbar = [...props.ui.toolbar];
    const index = toolbar.findIndex(entry => entry.id === id);
    if (index < 0 || index + delta < 0 || index + delta >= toolbar.length) return;
    toolbar.splice(index + delta, 0, ...toolbar.splice(index, 1));
    props.update({ type: "setToolbar", toolbar });
  };
  return (
    <View class="gap-1">
      <Text class="text-body-plus font-semibold text-ink">{t("toolbar.buttons")}</Text>
      <Each of={props.ui.toolbar} key={entry => entry.id}>
        {(entry, index) => (
          <View class="flex-row items-center gap-2">
            <Text class="flex-1 text-body text-ink">{t(titles[entry().id])}</Text>
            <UiButton label="↑" disabled={index() === 0} onPress={() => move(entry().id, -1)} />
            <UiButton label="↓" disabled={index() === props.ui.toolbar.length - 1} onPress={() => move(entry().id, 1)} />
            <HapticSwitch checked={entry().visible} onChange={visible => props.update({
              type: "setToolbar", toolbar: props.ui.toolbar.map(item => item.id === entry().id ? { ...item, visible } : item),
            })} />
          </View>
        )}
      </Each>
    </View>
  );
}
