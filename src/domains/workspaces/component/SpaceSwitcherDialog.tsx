import React, { useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { Separator } from "@unikit-bridge/ui";
import { josaRo } from "@/shared/i18n/lib/i18n";
import { ActionMenu, type MenuAnchor } from "@/shared/ui/component/ActionMenu";
import { ChromeIcon } from "@/shared/ui/component/ChromeIcon";
import { DialogCard } from "@/shared/ui/component/DialogCard";
import { DialogHeader } from "@/shared/ui/component/DialogHeader";
import { cva } from "class-variance-authority";
import { cn } from "@/shared/ui/lib/cn";
import { useI18n } from "@/shared/i18n/component/i18nContext";
import { dialogControls } from "@/shared/ui/constants/dialogControls";

const dialogClasses = {
  spaceDot: "size-[10px] rounded-full",
};

const spaceRowVariants = cva(
  // 44dp floor (issue #24): rows are the primary Space switching target in
  // the phone bottom sheet; the centered dialog shares the same geometry.
  "min-h-[44px] px-lg rounded-control flex-row items-center gap-md border border-transparent",
  {
    variants: {
      selected: {
        true: "bg-sunken-strong",
        false: "bg-transparent active:bg-sunken",
      },
    },
    defaultVariants: { selected: false },
  }
);

// One Space row, shared by the centered switcher dialog and the phone
// bottom sheet (issue #19) so both present the same dot/count/active mark.
function SpaceRow({
  workspace,
  selected,
  count,
  onSwitch,
  onManage,
}: {
  workspace: { id: string; name: string; color?: string };
  selected: boolean;
  count: number;
  onSwitch: () => void;
  onManage: (anchor: MenuAnchor) => void;
}) {
  const { tr } = useI18n();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tr("dialog.switchSpace", {
        name: workspace.name,
        ro: josaRo(workspace.name),
      })}
      className={cn(spaceRowVariants({ selected }))}
      onPress={onSwitch}
      onLongPress={(event) => {
        const { pageX, pageY } = event.nativeEvent;
        onManage({ x: pageX, y: pageY, width: 1, height: 1 });
      }}
    >
      <View
        className={cn(dialogClasses.spaceDot, !workspace.color && "bg-accent")}
        // Workspace colors are user/domain data, independent of the theme palette.
        style={workspace.color ? { backgroundColor: workspace.color } : undefined}
      />
      <View className="flex-1">
        <Text className={dialogControls.rowTitle}>{workspace.name}</Text>
      </View>
      <Text className={dialogControls.rowMeta}>{count}</Text>
      {selected && (
        <ChromeIcon name="check" className="size-[16px] text-accent-strong" />
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tr("dialog.manageSpace", { name: workspace.name })}
        hitSlop={8}
        className={dialogControls.closeButton}
        onPress={(event) => {
          const { pageX, pageY } = event.nativeEvent;
          onManage({ x: pageX, y: pageY, width: 1, height: 1 });
        }}
      >
        <ChromeIcon name="more" className="size-[16px] text-icon" />
      </Pressable>
    </Pressable>
  );
}

function NewSpaceRow({ onPress }: { onPress: () => void }) {
  const { tr } = useI18n();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={tr("dialog.newSpace")}
      className={cn(
        "min-h-[44px] px-lg rounded-control flex-row items-center gap-md bg-transparent active:bg-sunken"
      )}
      onPress={onPress}
    >
      <ChromeIcon name="plus" className="size-[15px] text-icon" />
      <Text className={dialogControls.rowTitle}>{tr("dialog.newSpace")}</Text>
    </Pressable>
  );
}

export interface SpaceSwitcherProps {
  workspaces: { id: string; name: string; color?: string }[];
  activeWorkspaceId: string;
  counts: Record<string, number>;
  onSwitch: (id: string) => void;
  onCreate: () => void;
  onEditColor?: () => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onReorder: (id: string, index: number) => void;
  onClose: () => void;
}

function SpaceSwitcherContent({
  workspaces,
  activeWorkspaceId,
  counts,
  onSwitch,
  onCreate,
  onEditColor,
  onRename,
  onDelete,
  onReorder,
  onClose,
  variant,
}: SpaceSwitcherProps & { variant: "dialog" | "sheet" }) {
  const { tr } = useI18n();
  const [menu, setMenu] = useState<{
    id: string;
    anchor?: MenuAnchor;
  } | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(
    null
  );
  const menuWorkspace = menu
    ? workspaces.find((workspace) => workspace.id === menu.id)
    : undefined;
  const menuIndex = menu
    ? workspaces.findIndex((workspace) => workspace.id === menu.id)
    : -1;
  return (
    <DialogCard
      variant={variant}
      className={
        variant === "dialog"
          ? "w-[268px] p-lg rounded-tile gap-xs"
          : undefined
      }
    >
      <DialogHeader
        title={
          <Text className={cn(dialogControls.title, "flex-1")}>
            {tr("dialog.spaces")}
          </Text>
        }
        closeLabel={tr("dialog.closeSpaces")}
        onClose={onClose}
      />
      {renaming ? (
        <View className="gap-lg">
          <TextInput
            accessibilityLabel={tr("dialog.renameSpace")}
            value={renaming.value}
            onChangeText={(value) =>
              setRenaming((current) =>
                current ? { ...current, value } : current
              )
            }
            autoFocus
            className={dialogControls.input}
            disableFullscreenUI
          />
          <View className="flex-row gap-md">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr("common.cancel")}
              className={cn(dialogControls.actionButton, "flex-1")}
              onPress={() => setRenaming(null)}
            >
              <Text className={dialogControls.actionLabel}>
                {tr("common.cancel")}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr("common.save")}
              disabled={!renaming.value.trim()}
              className={cn(
                dialogControls.actionButton,
                dialogControls.primaryAction,
                "flex-1",
                !renaming.value.trim() && "opacity-disabled"
              )}
              onPress={() => {
                const value = renaming.value.trim();
                if (!value) return;
                onRename(renaming.id, value);
                setRenaming(null);
              }}
            >
              <Text className={dialogControls.primaryActionLabel}>
                {tr("common.save")}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <>
          <ScrollView
            className="grow-0 shrink"
            contentContainerClassName="gap-[2px]"
            keyboardShouldPersistTaps="handled"
          >
            {workspaces.map((workspace) => (
              <SpaceRow
                key={workspace.id}
                workspace={workspace}
                selected={workspace.id === activeWorkspaceId}
                count={counts[workspace.id] ?? 0}
                onSwitch={() => onSwitch(workspace.id)}
                onManage={(anchor) => setMenu({ id: workspace.id, anchor })}
              />
            ))}
          </ScrollView>
          <Separator className="my-xs bg-hairline" />
          {onEditColor && <Pressable accessibilityRole="button" onPress={onEditColor}
            className="min-h-[44px] px-lg rounded-control flex-row items-center gap-md active:bg-sunken">
            <ChromeIcon name="edit" className="size-[15px] text-icon" />
            <Text className={dialogControls.rowTitle}>{tr('spaceColor.edit')}</Text>
          </Pressable>}
          <NewSpaceRow onPress={onCreate} />
        </>
      )}
      {menu && menuWorkspace && (
        <ActionMenu
          title={menuWorkspace.name}
          anchor={menu.anchor}
          onClose={() => setMenu(null)}
          items={[
            {
              id: "rename",
              label: tr("dialog.renameSpace"),
              icon: "edit",
              onPress: () => {
                setRenaming({
                  id: menuWorkspace.id,
                  value: menuWorkspace.name,
                });
              },
            },
            {
              id: "up",
              label: tr("dialog.moveSpaceUp"),
              icon: "chevronUp",
              disabled: menuIndex <= 0,
              onPress: () => onReorder(menuWorkspace.id, menuIndex - 1),
            },
            {
              id: "down",
              label: tr("dialog.moveSpaceDown"),
              icon: "chevronDown",
              disabled: menuIndex < 0 || menuIndex >= workspaces.length - 1,
              onPress: () => onReorder(menuWorkspace.id, menuIndex + 1),
            },
            {
              id: "delete",
              label: tr("dialog.deleteSpace"),
              icon: "trash",
              destructive: true,
              disabled: workspaces.length <= 1,
              onPress: () => onDelete(menuWorkspace.id),
            },
          ]}
        />
      )}
    </DialogCard>
  );
}

export function SpaceSwitcherDialog(props: SpaceSwitcherProps) {
  return <SpaceSwitcherContent {...props} variant="dialog" />;
}

// Phone-docked Space picker (issue #19): the same rows as the centered
// dialog in a full-width bottom card; the list scrolls between the fixed
// header and the new-Space action so long sets stay reachable.
export function SpaceSheet(props: SpaceSwitcherProps) {
  return <SpaceSwitcherContent {...props} variant="sheet" />;
}
