import type { Snapshot } from "@/shared/core/types";
import type { BrowserController } from "@/app/lib/BrowserController";
import type { LocalBookmarkSnapshot } from "./model";
import type { LocalAdapter } from "./outbound";

export function localBookmarkSnapshot(snapshot: Snapshot): LocalBookmarkSnapshot {
  return { bookmarks: snapshot.bookmarks ?? [], bookmarkFolders: snapshot.bookmarkFolders ?? [] };
}

function owner(item: { workspaceId?: string } | undefined): string {
  if (!item?.workspaceId) throw new Error("Missing Firefox bookmark owner");
  return item.workspaceId;
}

function destination(snapshot: Snapshot, parentId: string, existingOwner: string | null) {
  if (!parentId) return existingOwner ?? snapshot.activeWorkspaceId;
  const parentOwner = owner(snapshot.bookmarkFolders?.find(f => f.id === parentId));
  if (existingOwner && existingOwner !== parentOwner) throw new Error("Firefox bookmark move crosses Spaces");
  return parentOwner;
}

export function createLocalBookmarkAdapter(
  controller: Pick<BrowserController, "getSnapshot" | "applySyncBookmark">,
  assignGuid: (id: string, guid: string) => void
): LocalAdapter {
  return {
    getLocalSnapshot() {
      const snapshot = controller.getSnapshot();
      if (!snapshot) throw new Error("Local bookmark snapshot is not ready");
      return localBookmarkSnapshot(snapshot);
    },
    async applyIncoming(ops) {
      for (const op of ops) {
        if (op.kind === "reorderInFolder") {
          for (const [target, id] of op.orderedLocalIds.entries()) {
            await controller.applySyncBookmark(async (snapshot, commands) => {
              const bookmarks = snapshot.bookmarks ?? [];
              const siblings = bookmarks.filter(b => (b.folderId ?? "") === op.folderId);
              const item = siblings.find(b => b.id === id);
              const slot = siblings[target];
              if (!item || !slot || item === slot) return snapshot;
              return commands.syncMoveBookmark({ workspaceId: owner(item), bookmarkId: id, index: bookmarks.indexOf(slot) });
            });
          }
          continue;
        }
        let createdId: string | undefined;
        await controller.applySyncBookmark(async (snapshot, commands) => {
          const folder = snapshot.bookmarkFolders?.find(f => f.id === op.localId);
          const bookmark = snapshot.bookmarks?.find(b => b.id === op.localId);
          if (op.kind === "deleteFolder") return commands.syncRemoveFolder({ workspaceId: owner(folder), itemId: op.localId });
          if (op.kind === "deleteBookmark") return commands.syncRemoveBookmark({ workspaceId: owner(bookmark), itemId: op.localId });
          if (op.kind === "upsertFolder") {
            const workspaceId = destination(snapshot, op.parentFolderId, op.localId ? owner(folder) : null);
            if (folder && folder.title === op.title && (folder.parentFolderId ?? "") === op.parentFolderId) return snapshot;
            const after = await commands.syncPutFolder({ workspaceId, folderId: op.localId ?? "", title: op.title, parentFolderId: op.parentFolderId });
            if (!op.localId) createdId = after.bookmarkFolders?.at(-1)?.id;
            return after;
          }
          const workspaceId = destination(snapshot, op.folderId, op.localId ? owner(bookmark) : null);
          const { title, url } = op.kind === "setBookmarkFolder" ? bookmark! : op;
          if (bookmark && bookmark.title === title && bookmark.url === url && (bookmark.folderId ?? "") === op.folderId) return snapshot;
          const after = await commands.syncPutBookmark({ workspaceId, bookmarkId: op.localId ?? "", title, url, folderId: op.folderId });
          if (!op.localId) createdId = after.bookmarks?.at(-1)?.id;
          return after;
        });
        if ("guid" in op && op.guid && !op.localId) {
          if (!createdId) throw new Error("Cannot identify received Firefox bookmark");
          assignGuid(createdId, op.guid);
        }
      }
    },
  };
}
