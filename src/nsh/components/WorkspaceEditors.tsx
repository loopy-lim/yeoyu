import { effect, Scroll, signal, Text, View } from "nsh";
import { Input } from "nsh/base";
import { nshController } from "@/app/lib/nshControllerRuntime";
import { paneIds, type SplitLayout } from "@/domains/workspaces/lib/splitLayout";
import type { SplitGroup, Tab } from "@/shared/core/types";
import { useI18n } from "../ui/i18n";
import { DialogCard, DialogHeader, IconButton, ModalOverlay, UiButton } from "../ui/primitives";

interface EditorProps {
  onClose: () => void;
  onError: (error: unknown) => void;
}

export function TabNameEditor(props: EditorProps & { tab: Tab | null }) {
  const { t } = useI18n();
  const name = signal("");
  effect(() => name.set(props.tab?.customTitle ?? props.tab?.title ?? ""));
  return (
    <ModalOverlay open={!!props.tab} onClose={props.onClose}>
      <DialogCard>
        <DialogHeader title={<Text class="text-title text-ink">{t("chrome.renameTab")}</Text>}
          closeLabel={t("common.close")} onClose={props.onClose} />
        <Input value={name()} onChange={({ value }) => name.set(value)}
          class="h-[40px] rounded-control bg-sunken px-3 text-body text-ink" />
        <UiButton label={t("common.save")} variant="primary" onPress={() => {
          if (props.tab) void nshController.rename(props.tab.id, name().trim()).then(props.onClose, props.onError);
        }} />
      </DialogCard>
    </ModalOverlay>
  );
}

export function GroupEditor(props: EditorProps & {
  mode: "save" | "manage" | null;
  groups: readonly SplitGroup[];
  layout: SplitLayout | null;
  workspaceId: string;
  privateTab: boolean;
  onOpen: (group: SplitGroup) => void;
}) {
  const { t } = useI18n();
  const name = signal("");
  const editing = signal<SplitGroup | null>(null);
  const busy = signal(false);
  effect(() => {
    if (!props.mode) {
      name.set("");
      editing.set(null);
    }
  });
  const save = async () => {
    const layout = props.layout;
    const group = editing();
    if (!name().trim() || busy() || (!group && (!layout || props.privateTab))) return;
    busy.set(true);
    try {
      await nshController.splitGroupSave({
        splitGroupId: group?.id,
        name: name().trim(),
        workspaceId: props.workspaceId,
        paneIds: layout && !group ? paneIds(layout) : [],
        orientation: group?.orientation ?? layout!.orientation,
        ratioMilli: group?.ratioMilli ?? Math.round(layout!.ratio * 1000),
        crossRatioMilli: group?.crossRatioMilli ?? Math.round((layout?.crossRatio ?? 0.5) * 1000),
      });
      props.onClose();
    } catch (error) {
      props.onError(error);
    } finally {
      busy.set(false);
    }
  };
  return (
    <ModalOverlay open={!!props.mode} onClose={props.onClose}>
      <DialogCard variant="editor">
        <DialogHeader title={<Text class="text-title text-ink">{t(editing() ? "splitGroup.renameTitle" : props.mode === "save" ? "splitGroup.saveTitle" : "splitGroup.manageTitle")}</Text>}
          closeLabel={t("common.close")} onClose={props.onClose} />
        <If when={props.mode === "manage" && !editing()}>
          <If when={!props.groups.length}><Text class="text-body text-ink-muted">{t("splitGroup.empty")}</Text></If>
          <Scroll class="max-h-[320px]">
            <Each of={props.groups} key={group => group.id}>
              {group => (
                <View class="flex-row items-center gap-2">
                  <View class="flex-1" role="button" onPress={() => { props.onOpen(group()); props.onClose(); }}>
                    <Text class="text-body text-ink truncate">{group().name}</Text>
                  </View>
                  <UiButton label={t("splitGroup.rename", { name: group().name })} onPress={() => {
                    name.set(group().name);
                    editing.set(group());
                  }} />
                  <IconButton icon="close" label={t("splitGroup.remove", { name: group().name })}
                    onPress={() => void nshController.splitGroupRemove(group().id).catch(props.onError)} />
                </View>
              )}
            </Each>
          </Scroll>
        </If>
        <If when={props.mode === "save" && (!props.layout || props.privateTab)}>
          <Text class="text-body text-ink">{t(props.privateTab ? "splitGroup.private" : "splitGroup.none")}</Text>
        </If>
        <If when={editing() || (props.mode === "save" && props.layout && !props.privateTab)}>
          <Input testID="group-name" placeholder={t("splitGroup.nameLabel")} value={name()}
            onChange={({ value }) => name.set(value)} class="h-[40px] rounded-control bg-sunken px-3 text-body text-ink" />
          <UiButton testID="group-save" label={t("splitGroup.save")} disabled={!name().trim() || busy()}
            variant="primary" onPress={() => void save()} />
        </If>
      </DialogCard>
    </ModalOverlay>
  );
}
