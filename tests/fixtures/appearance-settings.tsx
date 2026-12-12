import { resolveTestClassNames } from "../uniwindTestHarness";
import { mock } from "bun:test";
import assert from "node:assert/strict";
import React, { useState, useSyncExternalStore } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { cardVariants, cn } from "@unikit-bridge/ui";
import {
  defaultUiPreferences,
  loadUiPreferences,
  reduceUiPreferences,
  saveUiPreferences,
  type UiPreferenceAction,
  type UiPreferences,
} from "../../src/domains/settings/lib/uiPreferences";
import { resolveTheme } from "../../src/shared/ui/constants/theme";

const { useResolveClassNames } = await import("uniwind");

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let systemScheme: "light" | "dark" = "light";
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const useScheme = () => useSyncExternalStore(subscribe, () => systemScheme);
let discardColor: (() => void) | undefined;
mock.module("react-native", () => ({
  Alert: {
    alert: (_title: string, _message: string, buttons: { onPress?: () => void }[]) => {
      discardColor = buttons[1].onPress;
    },
  },
  View: ({
    className,
    children,
    ...props
  }: {
    className?: string;
    children?: React.ReactNode;
  }) => {
    const resolvedStyle = useResolveClassNames(className ?? "");
    return React.createElement(
      "View",
      { ...props, className, resolvedStyle },
      children
    );
  },
  Text: "Text",
  TextInput: "TextInput",
  Pressable: "Pressable",
  StyleSheet: { create: (styles: unknown) => styles },
  useColorScheme: useScheme,
}));
mock.module("react-native-svg", () => ({ default: "Svg", Path: "Path" }));
const { AppearanceSettings } = await import(
  "../../src/domains/settings/component/AppearanceSettings"
);
const { ThemeContext } = await import("../../src/shared/ui/lib/themeContext");
const { settingsClasses } = await import(
  "../../src/domains/settings/component/kit"
);
const actions: UiPreferenceAction[] = [];
let current: UiPreferences;
let renderer: ReactTestRenderer;
function Scene({ hydrated = true }: { hydrated?: boolean }) {
  const [ui, setUi] = useState<UiPreferences>({
    ...defaultUiPreferences,
    colorSource: "custom",
    customColor: "#7d94d4",
  });
  const scheme = useScheme();
  current = ui;
  return (
    <ThemeContext.Provider value={resolveTheme(ui, "", scheme)}>
      <AppearanceSettings
        ui={ui}
        hydrated={hydrated}
        spaceColor=""
        spaceName="Home"
        onChange={(action) => {
          actions.push(action);
          setUi((previous) => reduceUiPreferences(previous, action));
        }}
      />
    </ThemeContext.Provider>
  );
}
const input = () => renderer.root.findByType("TextInput" as React.ElementType);
const choice = (label: string) =>
  renderer.root.findByProps({ accessibilityLabel: label });
const button = (label: string) =>
  renderer.root
    .findAllByType("Pressable" as React.ElementType)
    .find((node) =>
      node
        .findAllByType("Text" as React.ElementType)
        .some((text) => text.props.children === label)
    )!;
const restoreTheme = () => button("Restore my theme").props.onPress();
const savedColor = async () => {
  let json = "";
  await saveUiPreferences(async (value) => { json = value; }, current);
  return (await loadUiPreferences(async () => json)).savedTheme?.customColor;
};
const previewBackground = () => {
  const label = renderer.root
    .findAllByType("Text" as React.ElementType)
    .find(
      (node) =>
        typeof node.props.children === "string" &&
        node.props.children.startsWith("Preview · ")
    )!;
  return label.parent!.props.resolvedStyle.backgroundColor;
};
const previousError = console.error;
console.error = (...args: unknown[]) => {
  if (!String(args[0]).includes("react-test-renderer is deprecated"))
    previousError(...args);
};
try {
  await act(async () => {
    renderer = create(<Scene />);
  });
  assert.equal(choice("System").props.accessibilityState.checked, true);
  const groupClasses = cn(cardVariants(), settingsClasses.group);
  const groupCards = renderer!.root
    .findAllByType("div" as React.ElementType)
    .filter((node) => node.props.className === groupClasses);
  assert.ok(groupCards.length > 0, "appearance settings render group cards");
  const groupStyle = resolveTestClassNames(groupClasses);
  assert.deepEqual(
    Object.entries(groupStyle).filter(
      ([key, value]) => /gap|padding/i.test(key) && value !== 0
    ),
    [],
    "UniKit Card defaults add no gap or padding to a settings group"
  );
  assert.equal(button("Save current theme").props.disabled, false);
  await act(() => input().props.onChangeText("#0f0"));
  assert.equal(actions.length, 0, "typing cannot persist a custom seed");
  await act(() => choice("Dark").props.onPress());
  assert.equal(current!.colorMode, "dark");
  assert.equal(current!.customColor, "#7d94d4");
  assert.equal(
    input().props.value,
    "#0f0",
    "mode changes preserve the unsaved HEX draft"
  );
  assert.equal(
    previewBackground(),
    resolveTheme({
      appearance: "lavender",
      colorMode: "dark",
      colorSource: "custom",
      customColor: "#00ff00",
    }).sidebar
  );
  assert.equal(choice("Midnight").props.accessibilityState.checked, true);
  assert.equal(button("Save current theme").props.disabled, true);
  await act(() => choice("System").props.onPress());
  assert.equal(
    previewBackground(),
    resolveTheme({
      appearance: "lavender",
      colorMode: "light",
      colorSource: "custom",
      customColor: "#00ff00",
    }).sidebar
  );
  const count = actions.length;
  await act(() => {
    systemScheme = "dark";
    listeners.forEach((listener) => listener());
  });
  assert.equal(
    actions.length,
    count,
    "system updates must not persist a new preference"
  );
  assert.equal(
    previewBackground(),
    resolveTheme({
      appearance: "lavender",
      colorMode: "dark",
      colorSource: "custom",
      customColor: "#00ff00",
    }).sidebar
  );
  assert.equal(input().props.value, "#0f0");
  await act(() => button("Apply custom color").props.onPress());
  assert.equal(current!.customColor, "#00ff00");
  assert.equal(current!.colorMode, "system");
  assert.equal(button("Save current theme").props.disabled, false);
  await act(() => button("Save current theme").props.onPress());
  assert.equal(button("My theme applied").props.disabled, true);
  assert.equal(button("Replace my theme").props.disabled, true);
  await act(() => choice("Sage").props.onPress());
  assert.equal(current!.appearance, "warm");
  assert.equal(current!.colorMode, "light");
  assert.equal(input().props.value, "#82b478");
  await act(() => choice("Midnight").props.onPress());
  assert.equal(current!.colorMode, "dark");
  assert.equal(button("Restore my theme").props.disabled, false);
  await act(restoreTheme);
  assert.equal(current!.colorMode, "system");
  assert.equal(input().props.value, "#00ff00");
  await act(() => button("Restore default colors").props.onPress());
  assert.equal(current!.savedTheme, undefined);
  assert.equal(current!.customColor, undefined);
  await act(() => input().props.onChangeText("#123456"));
  await act(() => button("Apply custom color").props.onPress());
  assert.equal(current!.savedTheme, undefined);
  await act(() => input().props.onChangeText("#abcdef"));
  await act(() => choice("Sage").props.onPress());
  assert.equal(input().props.value, "#abcdef");
  assert.equal(current!.customColor, "#123456");
  assert.ok(discardColor);
  await act(() => discardColor!());
  discardColor = undefined;
  assert.equal(current!.customColor, "#82b478");
  await act(() => input().props.onChangeText("#abcdef"));
  const beforeReselect = actions.length;
  await act(() => choice("Sage").props.onPress());
  assert.equal(actions.length, beforeReselect);
  assert.equal(discardColor, undefined);
  assert.equal(input().props.value, "#abcdef");
  const replace = button("Replace my theme");
  assert.equal(replace.props.disabled, true);
  assert.equal(replace.props.accessibilityState.disabled, true);
  assert.equal(renderer!.root.findByProps({ accessibilityLiveRegion: "polite" }).props.children,
    "Apply or discard your HEX draft before saving the theme.");
  assert.equal(await savedColor(), "#123456");
  await act(() => button("Discard draft").props.onPress());
  assert.equal(button("Replace my theme").props.disabled, false);
  assert.equal(renderer!.root.findAllByProps({ accessibilityLiveRegion: "polite" }).length, 0);
  await act(() => choice("Dark").props.onPress());
  await act(() => choice("Midnight").props.onPress());
  assert.equal(current!.customColor, "#82b478");
  assert.equal(current!.colorMode, "dark");
  assert.ok(discardColor);
  await act(() => discardColor!());
  discardColor = undefined;
  assert.equal(current!.customColor, "#7d94d4");
  await act(restoreTheme);
  assert.equal(current!.customColor, "#123456");
  assert.equal(input().props.value, "#123456");
  await act(() => input().props.onChangeText("#456789"));
  await act(() => button("Apply custom color").props.onPress());
  await act(() => choice("Sage").props.onPress());
  assert.equal(current!.customColor, "#456789");
  assert.ok(discardColor);
  await act(() => discardColor!());
  assert.equal(current!.customColor, "#82b478");
  await act(restoreTheme);
  assert.equal(input().props.value, "#123456");
  await act(() => choice("Sage").props.onPress());
  await act(() => button("Replace my theme").props.onPress());
  assert.equal(await savedColor(), "#82b478");
  assert.equal(choice("Sage").props.accessibilityState.checked, true);
  assert.equal(button("My theme applied").props.accessibilityRole, "button");
  assert.equal(button("My theme applied").props.disabled, true);
  await act(() => choice("Midnight").props.onPress());
  await act(restoreTheme);
  assert.equal(choice("Sage").props.accessibilityState.checked, true);
  await act(() => input().props.onChangeText("#abcdef"));
  await act(() => button("Apply custom color").props.onPress());
  await act(() => button("Replace my theme").props.onPress());
  assert.equal(await savedColor(), "#abcdef");
  await act(() => button("Restore default colors").props.onPress());
  await act(() => choice("Sage").props.onPress());
  await act(() => choice("Midnight").props.onPress());
  await act(restoreTheme);
  assert.equal(choice("Custom color").props.disabled, true);
  await act(() => button("Restore default colors").props.onPress());
  await act(() => input().props.onChangeText("invalid"));
  assert.equal(button("Save current theme").props.disabled, true);
  assert.equal(button("Apply custom color").props.disabled, true);
  assert.equal(
    renderer!.root.findAllByProps({ accessibilityRole: "alert" }).length,
    1
  );
  assert.equal(choice("Move Back up").props.disabled, true);
  assert.equal(choice("Move Split down").props.disabled, true);
  await act(() => choice("Move Forward up").props.onPress());
  assert.equal(current!.toolbar[0]?.id, "forward");
  await act(() => choice("Forward").props.onPress());
  assert.equal(choice("Forward").props.accessibilityState.checked, false);
  await act(() => button("Minimal").props.onPress());
  assert.deepEqual(current!.toolbar.filter((item) => item.visible).map((item) => item.id), ["back", "address"]);
  await act(() => button("Default").props.onPress());
  assert.deepEqual(current!.toolbar, defaultUiPreferences.toolbar);
  await act(() => renderer.update(<Scene hydrated={false} />));
  assert.equal(choice("Back").props.disabled, true);
  assert.equal(choice("Move Back down").props.disabled, true);
  assert.equal(button("Minimal").props.disabled, true);
  assert.equal(choice("Light").props.disabled, true);
  assert.equal(choice("Sage").props.disabled, true);
  assert.equal(button("Save current theme").props.disabled, true);
  assert.equal(input().props.editable, false);
  await act(() => renderer.unmount());
} finally {
  console.error = previousError;
}
