import { cleanup, keymap, platform } from "nsh";
import { focusedWindow, type MenuItem } from "nsh/desktop";
import { readerCommands } from "./desktopWindows";
import type { CommandRegistry } from "@/domains/settings/lib/commandRegistry";
import type { AppLanguage } from "@/shared/i18n/lib/i18n";
import type { KeyBinding } from "@/shared/core/types";

const aliases: Record<string, string> = {
  equals: "plus", left_bracket: "[", right_bracket: "]", comma: ",", period: ".", slash: "/",
};

function shortcut(binding: KeyBinding) {
  const raw = binding.key.toLowerCase();
  const key = aliases[raw] ?? raw;
  if (!/^(?:[a-z0-9,./;\[\]`=-]|space|tab|enter|escape|plus|minus|left|right|up|down|f(?:[1-9]|1\d|2[0-4]))$/.test(key)) return;
  if (!binding.ctrl && !binding.meta && !binding.alt && key.length === 1) return;
  return [binding.ctrl && "ctrl", binding.meta && "cmd", binding.alt && "alt", binding.shift && "shift", key].filter(Boolean).join("+");
}

export function desktopMenu(registry: CommandRegistry, language: AppLanguage, bindings: readonly KeyBinding[]): MenuItem[] {
  const used = new Set<string>();
  const tabs: MenuItem[] = [];
  const navigation: MenuItem[] = [];
  const layout: MenuItem[] = [];
  for (const command of registry.entries(language)) {
    const target = /split|focusPane|sidebar|toolbar|space\./.test(command.id) ? layout
      : /^(tab\.|tabs\.|private\.|pins\.|favorites\.)/.test(command.id) ? tabs : navigation;
    const keys = bindings.filter(binding => binding.command === command.id).map(shortcut).filter(key => {
      if (!key || used.has(key)) return false;
      used.add(key);
      return true;
    });
    for (const key of keys.length ? keys : [undefined]) {
      const onSelect = () => {
        const reader = readerCommands.get(focusedWindow()?.id ?? "");
        if (reader) reader(command.id);
        else registry.execute(command.id);
      };
      if (platform.os === "linux" && key) {
        try {
          cleanup(keymap.bind(key, onSelect));
        } catch {
          continue;
        }
      } else target.push({ label: command.title, shortcut: key, onSelect });
    }
  }
  return [
    { label: "Yeoyu", submenu: [{ role: "quit" }] },
    { label: language === "ko" ? "편집" : "Edit", submenu: [{ role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }] },
    { label: language === "ko" ? "탭" : "Tabs", submenu: tabs },
    { label: language === "ko" ? "탐색" : "Navigation", submenu: navigation },
    { label: language === "ko" ? "보기" : "View", submenu: [...layout, { role: "toggleFullScreen" }] },
  ];
}
