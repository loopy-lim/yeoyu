import React, { useEffect, useRef } from "react";
import { Pressable, ScrollView, Text } from "react-native";
import { Kbd, Separator } from "@unikit-bridge/ui";
import { ChromeIcon, type IconName } from "@/shared/ui/component/ChromeIcon";
import { AnchoredMenuSurface } from "@/shared/ui/component/AnchoredMenuSurface";
import type { MenuAnchor } from "@/shared/ui/lib/menuLayout";
import { cva } from "class-variance-authority";
import { cn } from "@/shared/ui/lib/cn";
import { focusChromeControl } from "@/shared/platform/lib/platform";

export type { MenuAnchor } from "@/shared/ui/lib/menuLayout";
export interface MenuItem {
  id: string;
  label: string;
  icon?: IconName;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
  shortcut?: string;
  dividerBefore?: boolean;
}

const menuRowVariants = cva(
  "min-h-[38px] px-xl rounded-[8px] flex-row items-center gap-lg bg-transparent active:bg-sunken",
  {
    variants: { disabled: { true: "opacity-disabled", false: "" } },
    defaultVariants: { disabled: false },
  }
);

export function ActionMenu({
  title,
  anchor,
  items,
  onClose,
  autoFocusFirst = false,
}: {
  title: string;
  anchor?: MenuAnchor;
  items: MenuItem[];
  onClose: () => void;
  autoFocusFirst?: boolean;
}) {
  const first = useRef<React.ComponentRef<typeof Pressable>>(null);
  const firstEnabled = autoFocusFirst ? items.findIndex((item) => !item.disabled) : -1;
  useEffect(() => {
    if (firstEnabled < 0) return;
    const frame = requestAnimationFrame(() => focusChromeControl(first.current));
    return () => cancelAnimationFrame(frame);
  }, [firstEnabled]);
  return (
    <AnchoredMenuSurface
      title={title}
      anchor={anchor}
      preferredWidth={280}
      estimatedHeight={52 + items.length * 38}
      onClose={onClose}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        className="grow-0 shrink"
        contentContainerClassName="pb-xs gap-[2px]"
      >
        {items.map((item, index) => (
          <React.Fragment key={item.id}>
            {item.dividerBefore && index > 0 && (
              <Separator className="my-xs w-auto mx-sm bg-tile-border" />
            )}
            <Pressable
              ref={index === firstEnabled ? first : undefined}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              accessibilityState={{ disabled: !!item.disabled }}
              disabled={item.disabled}
              onPress={() => {
                onClose();
                item.onPress();
              }}
              className={cn(menuRowVariants({ disabled: !!item.disabled }), "focus:bg-sunken")}
            >
              <ChromeIcon
                name={item.icon ?? "chevronRight"}
                className={cn(
                  "size-[15px]",
                  item.destructive ? "text-error-ink" : "text-icon"
                )}
              />
              <Text
                numberOfLines={1}
                className={cn(
                  "text-body font-medium flex-1",
                  item.destructive ? "text-error-ink" : "text-ink"
                )}
              >
                {item.label}
              </Text>
              {item.shortcut && (
                <Kbd className="h-[22px] px-[6px] rounded-[5px] bg-sunken border border-hairline">
                  <Text className="text-[11px] leading-[14px] font-medium text-ink-faint">
                    {item.shortcut}
                  </Text>
                </Kbd>
              )}
            </Pressable>
          </React.Fragment>
        ))}
      </ScrollView>
    </AnchoredMenuSurface>
  );
}
