import {
  Overlay,
  Scroll,
  Text,
  View,
  windowSize,
  type JSX,
  type StyleProp,
  type ViewStyle,
} from "nsh";
import { Dialog, Switch } from "nsh/base";
import { nshPlatform } from "@/shared/platform/lib/nshPlatform";
import {
  menuPosition,
  type MenuAnchor,
} from "@/shared/ui/lib/menuLayout";
import { ChromeIcon, type IconName } from "./ChromeIcon";
import { useThemeAccessor } from "./theme";

export type { MenuAnchor };

export interface MenuItem {
  id: string;
  label: string;
  wrapLabel?: boolean;
  icon?: IconName;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
  shortcut?: string;
  dividerBefore?: boolean;
}

export function Separator(props: { class?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View
      class={props.class ?? "h-[1px] bg-hairline my-1"}
      style={props.style}
    />
  );
}

export function Badge(props: {
  children?: JSX.Element;
  class?: string;
  tone?: "default" | "accent" | "error";
}) {
  const bgClass = () => {
    if (props.tone === "accent") return "bg-accent";
    if (props.tone === "error") return "bg-error-bg";
    return "bg-sunken-strong";
  };
  const fgClass = () => {
    if (props.tone === "accent") return "text-ghost";
    if (props.tone === "error") return "text-error-ink";
    return "text-ink-muted";
  };
  return (
    <View
      class={`rounded-full px-2 py-0.5 items-center justify-center ${bgClass()} ${props.class ?? ""}`}
    >
      <Text class={`text-micro font-semibold ${fgClass()}`}>
        {props.children}
      </Text>
    </View>
  );
}

export function Kbd(props: { children?: JSX.Element; class?: string }) {
  return (
    <View
      class={`h-[22px] px-1.5 rounded-[5px] bg-sunken border border-hairline items-center justify-center ${props.class ?? ""}`}
    >
      <Text class="text-[11px] leading-[14px] font-medium text-ink-faint">
        {props.children}
      </Text>
    </View>
  );
}

export function Card(props: {
  children?: JSX.Element;
  class?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      class={`rounded-tile bg-surface-elevated border border-hairline overflow-hidden ${props.class ?? ""}`}
      style={props.style}
    >
      {props.children}
    </View>
  );
}

export function UiButton(props: {
  label: string;
  onPress: () => void;
  variant?: "default" | "primary" | "destructive" | "ghost";
  disabled?: boolean;
  icon?: IconName;
  testID?: string;
  class?: string;
}) {
  const theme = useThemeAccessor();
  const bg = () => {
    switch (props.variant) {
      case "primary":
        return "bg-accent-strong border-accent-strong";
      case "destructive":
        return "bg-error-bg border-error-ink";
      case "ghost":
        return "bg-transparent border-transparent";
      default:
        return "bg-sunken border-hairline";
    }
  };
  const fg = () => {
    switch (props.variant) {
      case "primary":
        return "text-ghost";
      case "destructive":
        return "text-error-ink";
      default:
        return "text-ink";
    }
  };
  return (
    <View
      testID={props.testID}
      role="button"
      accessibilityLabel={props.label}
      disabled={props.disabled}
      onPress={props.onPress}
      class={`min-h-[38px] px-3 py-2 rounded-control border flex-row items-center justify-center gap-1.5 active:opacity-60 disabled:opacity-40 ${bg()} ${props.class ?? ""}`}
    >
      <If when={props.icon}>
        {(name) => (
          <ChromeIcon
            name={name()}
            size={14}
            color={
              props.variant === "primary"
                ? theme().ghost
                : props.variant === "destructive"
                  ? theme().errorInk
                  : theme().icon
            }
          />
        )}
      </If>
      <Text class={`text-body font-semibold ${fg()}`}>{props.label}</Text>
    </View>
  );
}

export function IconButton(props: {
  label: string;
  icon: IconName;
  onPress: () => void;
  disabled?: boolean;
  active?: boolean;
  size?: number;
  iconSize?: number;
  color?: string;
  testID?: string;
  class?: string;
}) {
  const theme = useThemeAccessor();
  const dim = () => props.size ?? 34;
  return (
    <View
      testID={props.testID}
      role="button"
      accessibilityLabel={props.label}
      disabled={props.disabled}
      onPress={props.onPress}
      style={{ width: dim(), height: dim() }}
      class={`rounded-[8px] items-center justify-center border border-transparent active:opacity-60 disabled:opacity-40 ${props.active ? "bg-pill" : "bg-transparent"} ${props.class ?? ""}`}
    >
      <ChromeIcon
        name={props.icon}
        size={props.iconSize ?? 16}
        color={props.color ?? (props.active ? theme().accentStrong : theme().icon)}
      />
    </View>
  );
}

export function HapticSwitch(props: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}) {
  return (
    <Switch
      testID={props.testID}
      checked={props.checked}
      disabled={props.disabled}
      accessibilityLabel={props.accessibilityLabel}
      onChange={({ checked }) => {
        nshPlatform.haptic("tick");
        props.onChange(checked);
      }}
      class="w-[44px] h-[26px] rounded-full p-[2px] justify-center bg-switch-off checked:bg-accent disabled:opacity-40"
      thumbClass="w-[22px] h-[22px] rounded-full bg-surface-elevated"
    />
  );
}

export function FolderDisclosure(props: { open: boolean }) {
  const theme = useThemeAccessor();
  return (
    <View class="w-[14px] items-center justify-center">
      <ChromeIcon
        name={props.open ? "chevronDown" : "chevronRight"}
        size={12}
        color={theme().inkFaint}
      />
    </View>
  );
}

export type DialogCardVariant =
  | "dialog"
  | "compact"
  | "wide"
  | "editor"
  | "sheet"
  | "modal"
  | "appDialog";

const cardVariantClasses: Record<DialogCardVariant, string> = {
  dialog:
    "w-[92%] max-w-[520px] max-h-[82%] p-5 rounded-dialog gap-3 border border-hairline bg-surface-elevated shadow-dialog",
  compact:
    "w-[90%] max-w-[480px] max-h-[78%] p-5 rounded-dialog gap-3 border border-hairline bg-surface-elevated shadow-dialog",
  wide: "w-[94%] max-w-[1040px] max-h-[92%] rounded-dialog border border-hairline bg-surface-elevated overflow-hidden shadow-dialog",
  editor:
    "w-[92%] max-w-[760px] max-h-[88%] rounded-card p-5 gap-4 border border-hairline bg-surface-elevated shadow-dialog",
  sheet:
    "w-full max-h-[72%] p-5 gap-3 rounded-t-card border-t border-hairline bg-surface-elevated shadow-dialog",
  modal:
    "w-[92%] max-w-[480px] max-h-[82%] rounded-dialog p-4 border border-hairline bg-surface-elevated shadow-dialog",
  appDialog:
    "w-[90%] max-w-[620px] max-h-[80%] p-5 rounded-dialog gap-3 border border-hairline bg-surface-elevated shadow-dialog",
};

export function DialogCard(props: {
  variant?: DialogCardVariant;
  class?: string;
  style?: StyleProp<ViewStyle>;
  children?: JSX.Element;
}) {
  return (
    <View
      class={`${cardVariantClasses[props.variant ?? "dialog"]} ${props.class ?? ""}`}
      style={props.style}
    >
      {props.children}
    </View>
  );
}

export function DialogHeader(props: {
  title: JSX.Element;
  closeLabel: string;
  onClose: () => void;
  leading?: JSX.Element;
  children?: JSX.Element;
  class?: string;
}) {
  return (
    <View class={`flex-row items-center gap-2 ${props.class ?? ""}`}>
      {props.leading}
      <View class="flex-1">{props.title}</View>
      {props.children}
      <IconButton
        label={props.closeLabel}
        icon="close"
        onPress={props.onClose}
      />
    </View>
  );
}

export function ModalOverlay(props: {
  open: boolean;
  onClose: () => void;
  align?: "center" | "bottom";
  children?: JSX.Element;
}) {
  return (
    <Dialog
      open={props.open}
      onOpenChange={({ open }) => {
        if (!open) props.onClose();
      }}
      closeOnBackdropPress
      closeOnEscape
      class={`flex-1 bg-scrim ${props.align === "bottom" ? "justify-end items-center" : "justify-center items-center p-4"}`}
    >
      {props.children}
    </Dialog>
  );
}

export function ActionMenu(props: {
  open: boolean;
  title: string;
  anchor?: MenuAnchor;
  items: MenuItem[];
  onClose: () => void;
}) {
  const theme = useThemeAccessor();
  const win = windowSize;
  const menuHeight = () => Math.min(win().height * 0.7, 50 + props.items.length * 41);

  const pos = () =>
    menuPosition(
      props.anchor,
      { width: win().width, height: win().height },
      280,
      menuHeight()
    );

  return (
    <If when={props.open}>
      <Overlay
        onPressOutside={props.onClose}
        onCancel={props.onClose}
        class="flex-1 bg-transparent"
      >
        <View
          testID="action-menu"
          class="absolute w-[280px] rounded-tile bg-surface-elevated border border-hairline shadow-action-menu p-2 gap-1"
          style={{ left: pos().left, top: pos().top, height: menuHeight() }}
        >
          <Text class="px-2 py-1 text-small font-semibold text-ink-faint truncate">
            {props.title}
          </Text>
          <Scroll class="flex-1" contentClass="gap-0.5 pb-1">
            <Each of={props.items} key={(item) => item.id}>
              {(item, idx) => (
                <View>
                  <If when={item().dividerBefore && idx() > 0}>
                    <Separator class="my-1 mx-2 h-[1px] bg-tile-border" />
                  </If>
                  <View
                    role="button"
                    accessibilityLabel={item().label}
                    disabled={item().disabled}
                    onPress={() => {
                      const action = item().onPress;
                      props.onClose();
                      action();
                    }}
                    class="min-h-[38px] px-3 rounded-[8px] flex-row items-center gap-2.5 bg-transparent active:bg-sunken disabled:opacity-40"
                  >
                    <ChromeIcon
                      name={item().icon ?? "chevronRight"}
                      size={15}
                      color={item().destructive ? theme().errorInk : theme().icon}
                    />
                    <Text
                      class={`text-body font-medium flex-1 ${item().wrapLabel ? "" : "truncate"} ${item().destructive ? "text-error-ink" : "text-ink"}`}
                    >
                      {item().label}
                    </Text>
                    <If when={item().shortcut}>
                      {(sc) => <Kbd>{sc()}</Kbd>}
                    </If>
                  </View>
                </View>
              )}
            </Each>
          </Scroll>
        </View>
      </Overlay>
    </If>
  );
}
