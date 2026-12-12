import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { SettingsGroup, settingsClasses as c } from "./kit";
import { normalizeRoutePattern, type SpaceRoute } from "@/domains/workspaces/lib/spaceRoutes";
import { useI18n } from "@/shared/i18n/component/i18nContext";
import { cn } from "@/shared/ui/lib/cn";

export function SpaceRouteSettings({ rules, spaces, activeId, disabled, onChange }: {
  rules: SpaceRoute[]; spaces: readonly { id: string; name: string }[]; activeId?: string;
  disabled: boolean; onChange(rules: SpaceRoute[]): void;
}) {
  const { tr } = useI18n();
  const [editing, setEditing] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [chosen, setChosen] = useState<string>();
  const workspaceId = chosen ?? activeId;
  const pattern = normalizeRoutePattern(input);
  const duplicate = rules.some(r => r.pattern === pattern && r.pattern !== editing);
  const valid = pattern && !duplicate && spaces.some(s => s.id === workspaceId);
  const reset = () => { setEditing(null); setInput(""); setChosen(undefined); };
  const button = (label: string, press: () => void, blocked = false, description = label) => (
    <Pressable accessibilityRole="button" accessibilityLabel={description} accessibilityState={{ disabled: disabled || blocked }}
      disabled={disabled || blocked} onPress={press} className={cn(c.action, "min-h-[48px]", (disabled || blocked) && "opacity-disabled")}>
      <Text className="text-accent-strong">{label}</Text>
    </Pressable>
  );
  return <SettingsGroup heading={tr("routes.title")}><View className="px-xxl py-lg gap-lg">
    <Text className={c.rowDetail}>{tr("routes.help")}</Text>
    {rules.map(rule => <View key={rule.pattern} className="gap-sm border-b-hairline-width border-hairline py-md">
      <Text className={c.rowTitle}>{rule.pattern} → {spaces.find(s => s.id === rule.workspaceId)?.name ?? tr("routes.missing")}</Text>
      <View className="flex-row flex-wrap gap-sm">
        {button(tr("routes.edit"), () => { setEditing(rule.pattern); setInput(rule.pattern); setChosen(rule.workspaceId); }, false, `${tr("routes.edit")} ${rule.pattern}`)}
        {button(tr("routes.delete"), () => { onChange(rules.filter(r => r.pattern !== rule.pattern)); if (editing === rule.pattern) reset(); }, false, `${tr("routes.delete")} ${rule.pattern}`)}
      </View>
    </View>)}
    <Text className={c.rowTitle}>{tr("routes.pattern")}</Text>
    <TextInput accessibilityLabel={tr("routes.pattern")} value={input} onChangeText={setInput} placeholder="*.example.com"
      editable={!disabled} autoCorrect={false} autoCapitalize="none" className={c.field} />
    {input && (!pattern || duplicate) ? <Text className="text-error-ink">{tr(duplicate ? "routes.duplicate" : "routes.invalid")}</Text> : null}
    <Text className={c.rowTitle}>{tr("routes.destination")}</Text>
    <View className="flex-row flex-wrap gap-sm">{spaces.map(space => <Pressable key={space.id} accessibilityRole="radio"
      accessibilityState={{ checked: workspaceId === space.id, disabled }} disabled={disabled} onPress={() => setChosen(space.id)}
      className={cn(c.chip, "min-h-[48px]", workspaceId === space.id && c.chipSelected)}>
      <Text className="text-ink">{space.name}</Text>
    </Pressable>)}</View>
    <View className="flex-row flex-wrap gap-sm">
      {button(tr("common.save"), () => {
        if (!valid || !workspaceId) return;
        const row = { pattern, workspaceId };
        onChange(editing ? rules.map(r => r.pattern === editing ? row : r) : [...rules, row]); reset();
      }, !valid)}
      {editing && button(tr("common.cancel"), reset)}
    </View>
  </View></SettingsGroup>;
}
