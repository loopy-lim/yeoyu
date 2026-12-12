import React from "react";
import { josaRo } from "@/shared/i18n/lib/i18n";
import { ActionMenu, type MenuAnchor, type MenuItem } from "@/shared/ui/component/ActionMenu";
import { useI18n } from "@/shared/i18n/component/i18nContext";

export interface TabMenuTab {
  id: string;
  title: string;
  workspaceId: string;
  favorite: boolean;
  pinned: boolean;
}

export function TabContextMenuDialog({
  tab,
  workspaces,
  onToggleFavorite,
  onTogglePin,
  onDuplicate,
  onMoveToWorkspace,
  folders,
  onMoveToFolder,
  onCloseOthers,
  onClose,
  anchor,
  onCloseTab,
  onSplit,
  onReset,
  onCopyLink,
  onRename,
  onEnterSelection,
  onEdit,
  onOpenInNewWindow,
}: {
  tab: TabMenuTab | null;
  workspaces: { id: string; name: string }[];
  /** Absent for tabs that can never take a saved role (private browsing). */
  onToggleFavorite?: () => void;
  onTogglePin?: () => void;
  onDuplicate: () => void;
  onMoveToWorkspace: (id: string) => void;
  folders?: { id: string; title: string }[];
  onMoveToFolder?: (id: string) => void;
  onCloseOthers: () => void;
  onClose: () => void;
  anchor?: MenuAnchor;
  onCloseTab?: () => void;
  onSplit?: () => void;
  onReset?: () => void;
  onCopyLink?: () => void;
  onRename?: () => void;
  /** Enters the sidebar's multi-select mode with this tab pre-selected. */
  onEnterSelection?: () => void;
  /** Absent for private tabs and the focused pane. */
  onOpenInNewWindow?: () => void;
  onEdit?: () => void;
}) {
  const { tr } = useI18n();
  if (!tab) return null;
  const items: MenuItem[] = [];
  if (onCopyLink)
    items.push({
      id: "copy",
      label: tr("chrome.copyLink"),
      icon: "link",
      onPress: onCopyLink,
      shortcut: "⌘⇧C",
    });
  if (onRename)
    items.push({
      id: "rename",
      label: tr("chrome.renameTab"),
      icon: "edit",
      onPress: onRename,
    });
  if (onEnterSelection)
    items.push({
      id: "select",
      label: tr("chrome.selectTabs"),
      icon: "check",
      onPress: onEnterSelection,
    });
  if (onEdit)
    items.push({
      id: "edit",
      label: tr("chrome.editSaved"),
      icon: "edit",
      onPress: onEdit,
    });
  if (onReset && (tab.favorite || tab.pinned))
    items.push({
      id: "reset",
      label: tr("chrome.savedPage"),
      icon: "reload",
      onPress: onReset,
    });
  if (onSplit)
    items.push({
      id: "split",
      label: tr("chrome.openSplit"),
      icon: "split",
      onPress: onSplit,
    });
  items.push({
    id: "duplicate",
    label: tr("chrome.duplicateTab"),
    icon: "copy",
    onPress: onDuplicate,
  });
  if (onOpenInNewWindow)
    items.push({
      id: "window",
      label: tr("window.open"),
      icon: "external",
      onPress: onOpenInNewWindow,
    });
  if (onToggleFavorite)
    items.push({
      id: "favorite",
      label: tr(tab.favorite ? "dialog.removeFavorite" : "dialog.moveFavorite"),
      icon: "star",
      onPress: onToggleFavorite,
      dividerBefore: true,
    });
  if (onTogglePin)
    items.push({
      id: "pin",
      label: tr(tab.pinned ? "chrome.removePin" : "dialog.pinTab"),
      icon: "pin",
      onPress: onTogglePin,
      shortcut: "⌘D",
      dividerBefore: !onToggleFavorite,
    });
  if (onMoveToFolder) {
    for (const folder of folders ?? []) {
      items.push({
        id: `folder-${folder.id}`,
        label: tr("dialog.pinToFolder", { folder: folder.title }),
        wrapLabel: true,
        icon: "folder",
        onPress: () => onMoveToFolder(folder.id),
      });
    }
  }
  let firstMove = true;
  for (const workspace of workspaces) {
    if (workspace.id === tab.workspaceId) continue;
    items.push({
      id: `move-${workspace.id}`,
      label: tr("dialog.moveSpace", {
        name: workspace.name,
        ro: josaRo(workspace.name),
      }),
      icon: "space",
      onPress: () => onMoveToWorkspace(workspace.id),
      dividerBefore: firstMove,
    });
    firstMove = false;
  }
  items.push({
    id: "close-others",
    label: tr("dialog.closeOtherTabs"),
    icon: "closeOthers",
    onPress: onCloseOthers,
    dividerBefore: true,
  });
  if (onCloseTab)
    items.push({
      id: "close",
      label: tr("chrome.closeTab"),
      icon: "close",
      onPress: onCloseTab,
      shortcut: "⌘W",
    });
  return (
    <ActionMenu
      title={tab.title}
      anchor={anchor}
      items={items}
      onClose={onClose}
    />
  );
}
