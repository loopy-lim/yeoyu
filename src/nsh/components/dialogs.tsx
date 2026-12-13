import { Scroll, signal, Text, View } from "nsh";
import { Input } from "nsh/base";
import type { HistoryEntry } from "@/domains/navigation/lib/history";
import {
  matchingCommands,
  type ProductCommand,
} from "@/domains/settings/lib/commandRegistry";
import {
  normalizeBoostHost,
  type SiteBoost,
} from "@/domains/settings/lib/uiPreferences";
import { permissionSupportsOnce } from "@/domains/permissions/lib/permissionRequests";
import { permissionKindsFromEvent } from "@/domains/permissions/lib/permissions";
import type { Bookmark, BookmarkFolder, KeyBinding, Tab } from "@/shared/core/types";
import type { ActivePermissionPrompt } from "../hooks/useConsentPermissions";
import { ChromeIcon } from "../ui/ChromeIcon";
import { useI18n } from "../ui/i18n";
import {
  DialogCard,
  DialogHeader,
  HapticSwitch,
  IconButton,
  Kbd,
  ModalOverlay,
  UiButton,
} from "../ui/primitives";
import { useThemeAccessor } from "../ui/theme";
import { Favicon } from "./navigation";

export function HistoryDialog(props: {
  open: boolean;
  entries: readonly HistoryEntry[];
  onOpenUrl: (url: string) => void;
  onRemove?: (url: string) => void;
  onClearAll: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const query = signal("");

  const filtered = () => {
    const q = query().trim().toLowerCase();
    if (!q) return props.entries;
    return props.entries.filter(
      (e) =>
        e.title.toLowerCase().includes(q) || e.url.toLowerCase().includes(q)
    );
  };

  return (
    <ModalOverlay open={props.open} onClose={props.onClose}>
      <DialogCard variant="appDialog">
        <DialogHeader
          title={<Text class="text-title font-bold text-ink">{t("chrome.history")}</Text>}
          closeLabel={t("common.close")}
          onClose={props.onClose}
        >
          <If when={props.entries.length > 0}>
            <UiButton
              label={t("common.clear")}
              variant="destructive"
              onPress={props.onClearAll}
            />
          </If>
        </DialogHeader>

        <Input
          value={query()}
          placeholder={t("settings.search")}
          onChange={({ value }) => query.set(value)}
          class="h-[40px] rounded-control bg-sunken px-3 text-body text-ink border border-hairline"
        />

        <Scroll class="max-h-[380px]" contentClass="gap-1">
          <Each of={filtered()} key={(item) => `${item.url}:${item.at}`}>
            {(entry) => (
              <View class="min-h-[46px] px-2.5 py-1.5 rounded-control flex-row items-center gap-2.5 bg-sunken">
                <View
                  role="button"
                  onPress={() => {
                    props.onClose();
                    props.onOpenUrl(entry().url);
                  }}
                  class="flex-1 flex-row items-center gap-2.5"
                >
                  <Favicon url={entry().url} title={entry().title} size={18} />
                  <View class="flex-1">
                    <Text class="text-body font-medium text-ink truncate">
                      {entry().title || entry().url}
                    </Text>
                    <Text class="text-small text-ink-faint truncate">
                      {entry().url}
                    </Text>
                  </View>
                </View>
                <If when={props.onRemove}>
                  {(remove) => (
                    <IconButton
                      label={t("common.close")}
                      icon="close"
                      size={28}
                      iconSize={13}
                      onPress={() => remove()(entry().url)}
                    />
                  )}
                </If>
              </View>
            )}
          </Each>
        </Scroll>
      </DialogCard>
    </ModalOverlay>
  );
}

export function BookmarksDialog(props: {
  open: boolean;
  bookmarks: readonly Bookmark[];
  folders: readonly BookmarkFolder[];
  currentTab: Tab | null;
  onCreateBookmark: (title: string, url: string, folderId: string) => void;
  onUpdateBookmark: (id: string, title: string, url: string) => void;
  onRemoveBookmark: (id: string) => void;
  onCreateFolder: (title: string, parentFolderId: string) => void;
  onRemoveFolder: (id: string) => void;
  onOpenBookmark: (id: string) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const theme = useThemeAccessor();
  const folderId = signal("");
  const titleDraft = signal("");
  const urlDraft = signal("");
  const editingId = signal<string | null>(null);
  const folderDraft = signal("");

  const visibleFolders = () =>
    props.folders.filter((f) => (f.parentFolderId ?? "") === folderId());
  const visibleBookmarks = () =>
    props.bookmarks.filter((b) => (b.folderId ?? "") === folderId());

  return (
    <ModalOverlay open={props.open} onClose={props.onClose}>
      <DialogCard variant="appDialog">
        <DialogHeader
          title={<Text class="text-title font-bold text-ink">{t("data.bookmarks")}</Text>}
          closeLabel={t("common.close")}
          onClose={props.onClose}
        />

        <View class="gap-2">
          <Input
            value={titleDraft()}
            placeholder={t("chrome.bookmarkName")}
            onChange={({ value }) => titleDraft.set(value)}
            class="h-[38px] rounded-control bg-sunken px-3 text-body text-ink border border-hairline"
          />
          <Input
            value={urlDraft()}
            placeholder="https://"
            keyboardType="url"
            autoCapitalize="none"
            autoCorrect={false}
            onChange={({ value }) => urlDraft.set(value)}
            class="h-[38px] rounded-control bg-sunken px-3 text-body text-ink border border-hairline"
          />
          <View class="flex-row gap-2">
            <UiButton
              label={editingId() ? t("chrome.saveBookmark") : t("chrome.addBookmark")}
              variant="primary"
              onPress={() => {
                const title = titleDraft().trim();
                const url = urlDraft().trim();
                if (!title || !url) return;
                const edit = editingId();
                if (edit) props.onUpdateBookmark(edit, title, url);
                else props.onCreateBookmark(title, url, folderId());
                editingId.set(null);
                titleDraft.set("");
                urlDraft.set("");
              }}
            />
            <If when={props.currentTab}>
              {(tab) => (
                <UiButton
                  label={t("chrome.addPage")}
                  onPress={() =>
                    props.onCreateBookmark(
                      tab().title || tab().url,
                      tab().url,
                      folderId()
                    )
                  }
                />
              )}
            </If>
          </View>
        </View>

        <View class="flex-row gap-2">
          <Input
            value={folderDraft()}
            placeholder={t("chrome.newFolder")}
            onChange={({ value }) => folderDraft.set(value)}
            class="flex-1 h-[38px] rounded-control bg-sunken px-3 text-body text-ink border border-hairline"
          />
          <UiButton
            label={t("chrome.addFolder")}
            onPress={() => {
              const name = folderDraft().trim();
              if (!name) return;
              props.onCreateFolder(name, folderId());
              folderDraft.set("");
            }}
          />
        </View>

        <If when={folderId().length > 0}>
          <View
            role="button"
            onPress={() => {
              const current = props.folders.find((f) => f.id === folderId());
              folderId.set(current?.parentFolderId ?? "");
            }}
            class="flex-row items-center gap-2 px-2 py-1.5 rounded-control bg-sunken"
          >
            <ChromeIcon name="back" size={14} color={theme().icon} />
            <Text class="text-body font-medium text-ink">
              {props.folders.find((f) => f.id === folderId())?.title ?? t("common.back")}
            </Text>
          </View>
        </If>

        <Scroll class="max-h-[260px]" contentClass="gap-1">
          <Each of={visibleFolders()} key={(f) => f.id}>
            {(folder) => (
              <View class="min-h-[42px] px-2.5 rounded-control bg-sunken flex-row items-center gap-2">
                <View
                  role="button"
                  onPress={() => folderId.set(folder().id)}
                  class="flex-1 flex-row items-center gap-2"
                >
                  <ChromeIcon name="folder" size={16} color={theme().inkMuted} />
                  <Text class="flex-1 text-body font-medium text-ink truncate">
                    {folder().title}
                  </Text>
                </View>
                <IconButton
                  label={t("common.close")}
                  icon="trash"
                  size={28}
                  iconSize={13}
                  onPress={() => props.onRemoveFolder(folder().id)}
                />
              </View>
            )}
          </Each>

          <Each of={visibleBookmarks()} key={(b) => b.id}>
            {(bm) => (
              <View class="min-h-[46px] px-2.5 py-1 rounded-control bg-sunken flex-row items-center gap-2">
                <View
                  role="button"
                  onPress={() => {
                    props.onClose();
                    props.onOpenBookmark(bm().id);
                  }}
                  class="flex-1 flex-row items-center gap-2"
                >
                  <Favicon url={bm().url} title={bm().title} size={16} />
                  <View class="flex-1">
                    <Text class="text-body font-medium text-ink truncate">
                      {bm().title}
                    </Text>
                    <Text class="text-small text-ink-faint truncate">
                      {bm().url}
                    </Text>
                  </View>
                </View>
                <IconButton
                  label={t("chrome.editBookmarkNamed", { name: bm().title })}
                  icon="edit"
                  size={28}
                  iconSize={13}
                  onPress={() => {
                    editingId.set(bm().id);
                    titleDraft.set(bm().title);
                    urlDraft.set(bm().url);
                  }}
                />
                <IconButton
                  label={t("chrome.removeBookmarkNamed", { name: bm().title })}
                  icon="close"
                  size={28}
                  iconSize={13}
                  onPress={() => props.onRemoveBookmark(bm().id)}
                />
              </View>
            )}
          </Each>
        </Scroll>
      </DialogCard>
    </ModalOverlay>
  );
}

export function CommandPaletteDialog(props: {
  open: boolean;
  commands: readonly ProductCommand[];
  bindings: readonly KeyBinding[];
  onExecute: (commandId: string) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const query = signal("");

  const results = () => {
    const q = query().trim();
    if (!q) return [...props.commands];
    return matchingCommands(q, [...props.commands]);
  };

  const shortcutFor = (cmdId: string): string | undefined => {
    const binding = props.bindings.find((b) => b.command === cmdId);
    if (!binding) return undefined;
    const mods = [
      binding.ctrl ? "Ctrl" : "",
      binding.meta ? "⌘" : "",
      binding.alt ? "Alt" : "",
      binding.shift ? "Shift" : "",
    ]
      .filter(Boolean)
      .join("+");
    return mods ? `${mods}+${binding.key.toUpperCase()}` : binding.key.toUpperCase();
  };

  return (
    <ModalOverlay open={props.open} onClose={props.onClose}>
      <DialogCard variant="appDialog">
        <DialogHeader
          title={<Text class="text-title font-bold text-ink">{t("command.searchCommands")}</Text>}
          closeLabel={t("common.close")}
          onClose={props.onClose}
        />
        <Input
          testID="command-palette-input"
          value={query()}
          placeholder={t("command.searchCommands")}
          onChange={({ value }) => query.set(value)}
          onSubmit={() => {
            const first = results()[0];
            if (!first) return;
            props.onClose();
            props.onExecute(first.id);
          }}
          class="h-[42px] rounded-field bg-sunken px-3 text-body text-ink border border-hairline"
        />
        <Scroll class="max-h-[340px]" contentClass="gap-1">
          <Each of={results()} key={(c) => c.id}>
            {(cmd) => (
              <View
                role="button"
                onPress={() => {
                  const id = cmd().id;
                  props.onClose();
                  props.onExecute(id);
                }}
                class="min-h-[42px] px-3 py-1.5 rounded-control flex-row items-center gap-2.5 bg-sunken active:bg-sunken-strong"
              >
                <Text class="flex-1 text-body font-medium text-ink truncate">
                  {cmd().title}
                </Text>
                <If when={shortcutFor(cmd().id)}>
                  {(sc) => <Kbd>{sc()}</Kbd>}
                </If>
              </View>
            )}
          </Each>
        </Scroll>
      </DialogCard>
    </ModalOverlay>
  );
}

export function PermissionDialog(props: {
  prompt: ActivePermissionPrompt | null;
  onDecide: (allow: boolean, remember: boolean) => void;
}) {
  const { t } = useI18n();
  const kinds = () =>
    props.prompt ? permissionKindsFromEvent(props.prompt.kind) : [];
  const canOnce = () => permissionSupportsOnce(kinds());

  return (
    <ModalOverlay
      open={Boolean(props.prompt)}
      onClose={() => props.onDecide(false, false)}
    >
      <If when={props.prompt}>
        {(prompt) => (
          <DialogCard variant="compact">
            <Text class="text-title font-bold text-ink">{t("permission.title")}</Text>
            <Text class="text-body-plus text-ink">
              {`${prompt().origin} · ${prompt().kind}`}
            </Text>
            <If when={prompt().ephemeral}>
              <Text class="text-body text-ink-muted">{t("permission.onceHelp")}</Text>
            </If>
            <View class="gap-2 pt-2">
              <If when={!prompt().ephemeral}>
                <UiButton
                  label={t("consent.autoplay.allow")}
                  variant="primary"
                  onPress={() => props.onDecide(true, true)}
                />
              </If>
              <If when={canOnce() || prompt().ephemeral}>
                <UiButton
                  label={t("permission.onceHelp")}
                  onPress={() => props.onDecide(true, false)}
                />
              </If>
              <UiButton
                label={t("consent.autoplay.block")}
                variant="destructive"
                onPress={() => props.onDecide(false, !prompt().ephemeral)}
              />
              <UiButton
                label={t("permission.dismiss")}
                variant="ghost"
                onPress={() => props.onDecide(false, false)}
              />
            </View>
          </DialogCard>
        )}
      </If>
    </ModalOverlay>
  );
}

export function BoostsDialog(props: {
  open: boolean;
  boosts: readonly SiteBoost[];
  onSave: (boosts: SiteBoost[]) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const hostDraft = signal("");
  const cssDraft = signal("");

  const addBoost = () => {
    const host = normalizeBoostHost(hostDraft());
    const css = cssDraft().trim();
    if (!host || !css) return;
    const rest = props.boosts.filter((b) => normalizeBoostHost(b.host) !== host);
    props.onSave([...rest, { host, css, enabled: true }]);
    hostDraft.set("");
    cssDraft.set("");
  };

  return (
    <ModalOverlay open={props.open} onClose={props.onClose}>
      <DialogCard variant="editor">
        <DialogHeader
          title={<Text class="text-title font-bold text-ink">{t("advanced.boosts")}</Text>}
          closeLabel={t("common.close")}
          onClose={props.onClose}
        />
        <Text class="text-body text-ink-muted">{t("advanced.boostsDetail")}</Text>
        <View class="gap-2">
          <Input
            value={hostDraft()}
            placeholder="example.com"
            autoCapitalize="none"
            autoCorrect={false}
            onChange={({ value }) => hostDraft.set(value)}
            class="h-[38px] rounded-control bg-sunken px-3 text-body text-ink border border-hairline"
          />
          <Input
            value={cssDraft()}
            placeholder={t("dialog.boostCss", { number: 1 })}
            multiline
            onChange={({ value }) => cssDraft.set(value)}
            class="h-[80px] rounded-control bg-sunken p-2.5 text-body text-ink border border-hairline"
          />
          <UiButton label={t("chrome.addBookmark")} variant="primary" onPress={addBoost} />
        </View>
        <Scroll class="max-h-[220px]" contentClass="gap-1.5">
          <Each of={props.boosts} key={(b) => b.host}>
            {(boost) => (
              <View class="p-2.5 rounded-control bg-sunken border border-hairline flex-row items-center gap-2">
                <View class="flex-1">
                  <Text class="text-body font-semibold text-ink">{boost().host}</Text>
                  <Text class="text-small text-ink-faint truncate">{boost().css}</Text>
                </View>
                <HapticSwitch
                  checked={boost().enabled !== false}
                  onChange={(enabled) =>
                    props.onSave(
                      props.boosts.map((item) =>
                        item.host === boost().host ? { ...item, enabled } : item
                      )
                    )
                  }
                />
                <IconButton
                  label={t("common.close")}
                  icon="trash"
                  size={28}
                  iconSize={13}
                  onPress={() =>
                    props.onSave(props.boosts.filter((item) => item.host !== boost().host))
                  }
                />
              </View>
            )}
          </Each>
        </Scroll>
      </DialogCard>
    </ModalOverlay>
  );
}

export function KeyboardSettingsDialog(props: {
  open: boolean;
  bindings: readonly KeyBinding[];
  commands: readonly ProductCommand[];
  onDefaults: () => void;
  onSave: (bindings: KeyBinding[]) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const query = signal("");

  const labelFor = (id: string) =>
    props.commands.find((c) => c.id === id)?.title ?? id;

  const filtered = () => {
    const q = query().trim().toLowerCase();
    if (!q) return props.bindings;
    return props.bindings.filter(
      (b) =>
        b.command.toLowerCase().includes(q) ||
        labelFor(b.command).toLowerCase().includes(q) ||
        b.key.toLowerCase().includes(q)
    );
  };

  const formatChord = (b: KeyBinding) =>
    [b.ctrl ? "Ctrl" : "", b.meta ? "⌘" : "", b.alt ? "Alt" : "", b.shift ? "Shift" : "", b.key.toUpperCase()]
      .filter(Boolean)
      .join("+");

  return (
    <ModalOverlay open={props.open} onClose={props.onClose}>
      <DialogCard variant="editor">
        <DialogHeader
          title={<Text class="text-title font-bold text-ink">{t("keyboard.title")}</Text>}
          closeLabel={t("common.close")}
          onClose={props.onClose}
        >
          <UiButton label={t("toolbar.default")} onPress={props.onDefaults} />
        </DialogHeader>
        <Text class="text-body text-ink-muted">{t("keyboard.help")}</Text>
        <Input
          value={query()}
          placeholder={t("keyboard.search")}
          onChange={({ value }) => query.set(value)}
          class="h-[38px] rounded-control bg-sunken px-3 text-body text-ink border border-hairline"
        />
        <Scroll class="max-h-[340px]" contentClass="gap-1">
          <Each
            of={filtered()}
            key={(b) => `${b.command}:${b.key}:${b.meta}:${b.ctrl}:${b.alt}:${b.shift}`}
          >
            {(binding) => (
              <View class="min-h-[42px] px-3 py-1.5 rounded-control bg-sunken flex-row items-center gap-2">
                <Text class="flex-1 text-body text-ink truncate">
                  {labelFor(binding().command)}
                </Text>
                <Kbd>{formatChord(binding())}</Kbd>
                <IconButton
                  label={t("keyboard.remove")}
                  icon="close"
                  size={26}
                  iconSize={12}
                  onPress={() =>
                    props.onSave(
                      props.bindings.filter((item) => item !== binding())
                    )
                  }
                />
              </View>
            )}
          </Each>
        </Scroll>
      </DialogCard>
    </ModalOverlay>
  );
}
