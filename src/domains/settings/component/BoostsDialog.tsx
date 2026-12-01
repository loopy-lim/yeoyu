import React, { useState } from "react";
import { Pressable, ScrollView, Switch, Text, TextInput, View } from "react-native";
import { ChromeIcon } from "@/shared/ui/component/ChromeIcon";
import { DialogCard } from "@/shared/ui/component/DialogCard";
import { DialogHeader } from "@/shared/ui/component/DialogHeader";
import { cn } from "@/shared/ui/lib/cn";
import { useI18n } from "@/shared/i18n/component/i18nContext";
import { validateBoostDrafts } from "@/domains/settings/lib/uiPreferences";
import { dialogControls } from "@/shared/ui/constants/dialogControls";

const dialogClasses = {
  inputMultiline:
    "min-h-[84px] p-xl rounded-field text-ink bg-surface-elevated border border-hairline text-body [text-align-vertical:top]",
  boostForm: "p-lg rounded-tile bg-sunken border border-hairline gap-md mb-md",
};

export interface BoostDraft {
  host: string;
  css: string;
  enabled: boolean;
}

export function BoostsDialog({
  boosts,
  onSave,
  onClose,
}: {
  boosts: BoostDraft[];
  onSave: (boosts: BoostDraft[]) => void;
  onClose: () => void;
}) {
  const { tr } = useI18n();
  const [draft, setDraft] = useState<BoostDraft[]>(boosts);
  const validation = validateBoostDrafts(draft);
  const hostError = (index: number) => {
    const code = validation.errors[index]?.hostCode;
    if (code === "duplicate") return tr("dialog.boostDuplicate", { host: validation.boosts[index].host.replace(/^www\./, "") });
    if (code === "invalid") return tr("dialog.boostHostInvalid");
    return tr("dialog.boostHostRequired");
  };
  const update = (index: number, patch: Partial<BoostDraft>) =>
    setDraft((current) =>
      current.map((boost, i) => (i === index ? { ...boost, ...patch } : boost))
    );
  return (
    <DialogCard variant="dialog" className="max-w-[600px]">
      <DialogHeader
        title={<Text className={cn(dialogControls.title, "flex-1")}>{tr("dialog.siteBoosts")}</Text>}
        closeLabel={tr("dialog.closeBoosts")}
        onClose={onClose}
      />
      <Text className={dialogControls.rowMeta}>
        {tr("dialog.boostHelp")}
      </Text>
      <ScrollView className="max-h-[420px]">
        {draft.map((boost, index) => (
          <View key={index} className={dialogClasses.boostForm}>
            <View className="flex-row items-center gap-md">
              <TextInput
                accessibilityLabel={tr("dialog.boostHost", { number: index + 1 })}
                value={boost.host}
                onChangeText={(host) => update(index, { host })}
                placeholder="example.com"
                placeholderTextColorClassName="accent-ink-faint"
                autoCapitalize="none"
                autoCorrect={false}
                className={cn(dialogControls.input, "flex-1")}
                disableFullscreenUI
              />
              <Switch
                accessibilityLabel={tr("dialog.boostEnabled", { number: index + 1 })}
                value={boost.enabled}
                onValueChange={(enabled) => update(index, { enabled })}
                trackColorOffClassName="accent-switch-off"
                trackColorOnClassName="accent-accent"
                thumbColorClassName="accent-surface-elevated"
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tr("dialog.removeBoost", { number: index + 1 })}
                className={dialogControls.closeButton}
                onPress={() =>
                  setDraft((current) => current.filter((_, i) => i !== index))
                }
              >
                <ChromeIcon
                  name="close"
                  className="size-[16px] text-icon"
                />
              </Pressable>
            </View>
            {!!validation.errors[index]?.host && <Text accessibilityRole="alert" className={cn(dialogControls.rowMeta, "text-error-ink")}>{hostError(index)}</Text>}
            {!validation.errors[index]?.host && <Text className={dialogControls.rowMeta}>{tr("dialog.boostHostValue", { host: validation.boosts[index].host })}</Text>}
            <TextInput
              accessibilityLabel={tr("dialog.boostCss", { number: index + 1 })}
              value={boost.css}
              onChangeText={(css) => update(index, { css })}
              placeholder={"body { background: #222; }"}
              placeholderTextColorClassName="accent-ink-faint"
              multiline
              autoCapitalize="none"
              autoCorrect={false}
              className={dialogClasses.inputMultiline}
              disableFullscreenUI
            />
            {!!validation.errors[index]?.css && <Text accessibilityRole="alert" className={cn(dialogControls.rowMeta, "text-error-ink")}>{tr("dialog.boostCssRequired")}</Text>}
          </View>
        ))}
        {draft.length === 0 && (
          <Text className={dialogControls.emptyState}>
            {tr("dialog.noBoosts")}
          </Text>
        )}
      </ScrollView>
      <View className="flex-row gap-md">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr("dialog.addBoost")}
          className={cn(dialogControls.actionButton, "flex-1 flex-row gap-sm")}
          onPress={() =>
            setDraft((current) => [
              ...current,
              { host: "", css: "", enabled: true },
            ])
          }
        >
          <ChromeIcon name="plus" className="size-[16px] text-icon" />
          <Text className={dialogControls.actionLabel}>{tr("dialog.addBoost")}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr("dialog.saveBoosts")}
          accessibilityState={{ disabled: !validation.valid }}
          disabled={!validation.valid}
          className={cn(
            dialogControls.actionButton,
            dialogControls.primaryAction,
            "flex-1",
            !validation.valid && "opacity-disabled"
          )}
          onPress={() => { if (validation.valid) onSave(validation.boosts); }}
        >
          <Text className={dialogControls.primaryActionLabel}>{tr("dialog.saveBoosts")}</Text>
        </Pressable>
      </View>
    </DialogCard>
  );
}
