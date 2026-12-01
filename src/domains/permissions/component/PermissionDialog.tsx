import React from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { DialogCard } from "@/shared/ui/component/DialogCard";
import { DialogHeader } from "@/shared/ui/component/DialogHeader";
import { cn } from "@/shared/ui/lib/cn";
import { permissionSupportsOnce } from "@/domains/permissions/lib/permissionRequests";
import { useI18n } from "@/shared/i18n/component/i18nContext";
import { PERMISSION_KINDS, type PermissionKind } from "@/domains/settings/lib/uiPreferences";
import { dialogControls } from "@/shared/ui/constants/dialogControls";

const dialogClasses = {
  permissionScroll: "grow-0",
  permissionContent: "gap-xxxl",
  permissionOrigin: "text-ink text-icon-size leading-[24px] font-semibold",
  permissionSite: "p-xxxl rounded-card bg-sunken border border-hairline gap-lg",
  permissionDescription: "text-ink-muted text-input-plus leading-[21px]",
  permissionActions: "gap-lg",
};

export interface PermissionRequestInfo {
  ephemeral?: boolean;
  origin: string;
  kinds: string[];
}

// Gecko remembers content grants. Only camera/microphone callbacks support
// one-request permission; saved media rules can still grant later requests.
export function PermissionDialog({
  request,
  onDecide,
  onDismiss,
}: {
  request: PermissionRequestInfo;
  onDecide: (choice: "once" | "always" | "block") => void;
  onDismiss: () => void;
}) {
  const { tr } = useI18n();
  const persistentStorage = request.kinds.includes("persistent-storage");
  const oneTimePermission = permissionSupportsOnce(request.kinds);
  const privateMedia = !!request.ephemeral && oneTimePermission;
  const allowLabel = tr(persistentStorage ? "permission.allowStorage" : privateMedia ? "permission.allowOnce" : request.ephemeral ? "permission.allowPrivate" : "permission.allowSite");
  const blockLabel = tr(request.ephemeral ? privateMedia ? "permission.denyOnce" : "permission.blockPrivate" : "permission.blockSite");
  const kinds = request.kinds.map((kind) =>
    (PERMISSION_KINDS as string[]).includes(kind)
      ? tr(`consent.kind.${kind as PermissionKind}`)
      : kind
  ).join(tr("permission.and")) || tr("permission.capability");
  return (
    <DialogCard variant="dialog" className="max-w-[460px]">
      <DialogHeader
        title={
          <Text className={cn(dialogControls.title, "flex-1")}>
            {tr("permission.title")}
          </Text>
        }
        closeLabel={tr("permission.dismiss")}
        onClose={onDismiss}
      />
      <ScrollView
        className={dialogClasses.permissionScroll}
        contentContainerClassName={dialogClasses.permissionContent}
        keyboardShouldPersistTaps="handled"
      >
        <View className={dialogClasses.permissionSite}>
          <Text selectable className={dialogClasses.permissionOrigin}>
            {request.origin}
          </Text>
          <Text className={dialogClasses.permissionDescription}>
            {tr("permission.wants", { kinds })}
          </Text>
        </View>
        <Text className={dialogClasses.permissionDescription}>
          {tr(
            persistentStorage
              ? "permission.storageWarning"
              : privateMedia
                ? "permission.onceHelp"
                : request.ephemeral
                  ? "permission.privateScope"
                  : "permission.savedScope"
          )}
        </Text>
        <View className={dialogClasses.permissionActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={allowLabel}
            className={cn(
              dialogControls.actionButton,
              dialogControls.primaryAction
            )}
            onPress={() => onDecide(privateMedia ? "once" : "always")}
          >
            <Text className={dialogControls.primaryActionLabel}>
              {allowLabel}
            </Text>
          </Pressable>
          {!request.ephemeral && oneTimePermission && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={tr("permission.allowOnce")}
              className={dialogControls.actionButton}
              onPress={() => onDecide("once")}
            >
              <Text className={dialogControls.actionLabel}>
                {tr("permission.allowOnce")}
              </Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={blockLabel}
            className={dialogControls.actionButton}
            onPress={() => onDecide("block")}
          >
            <Text className={dialogControls.actionLabel}>
              {blockLabel}
            </Text>
          </Pressable>
        </View>
        <Text className={dialogClasses.permissionDescription}>
          {tr("permission.dismissHelp")}
        </Text>
      </ScrollView>
    </DialogCard>
  );
}
