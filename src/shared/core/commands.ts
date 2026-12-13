import { host, nativeModule } from "nsh";
import {
  YeoyuCoreError,
  type BookmarkCreateInput,
  type BookmarkFolderCreateInput,
  type BookmarkFolderIdInput,
  type BookmarkFolderRenameInput,
  type BookmarkFolderSetParentInput,
  type BookmarkIdInput,
  type BookmarkMoveInput,
  type BookmarkOpenInput,
  type BookmarkSetFolderInput,
  type BookmarkUpdateInput,
  type BrowserSnapshotInput,
  type InvokeOptions,
  type KeymapSetInput,
  type Snapshot,
  type SnapshotRestoreInput,
  type SplitGroupIdInput,
  type SplitGroupSaveInput,
  type SyncMoveBookmarkInput,
  type SyncPutBookmarkInput,
  type SyncPutFolderInput,
  type SyncRemoveItemInput,
  type TabCloseInput,
  type TabCreateInput,
  type TabFavoriteInput,
  type TabIdInput,
  type TabMoveInput,
  type TabNavigatedInput,
  type TabOpenExternalInput,
  type TabPinnedInput,
  type TabRenameInput,
  type TabWorkspaceInput,
  type TabsHiddenInput,
  type WorkArchiveExportInput,
  type WorkArchiveExportOutput,
  type WorkArchiveImportInput,
  type WorkArchivePrepareInput,
  type WorkArchivePreview,
  type WorkArchivePreviewInput,
  type WorkspaceCreateInput,
  type WorkspaceIdInput,
  type WorkspaceMoveInput,
  type WorkspaceRenameInput,
} from "./types";

interface YeoyuNativeExports {
  YeoyuCore: {
    invoke(command: string, payloadJson: string): string;
  };
}

let cachedNativeCore: YeoyuNativeExports["YeoyuCore"] | null | undefined;

function getNativeCore(): YeoyuNativeExports["YeoyuCore"] | null {
  if (cachedNativeCore !== undefined) return cachedNativeCore;
  try {
    const mod = nativeModule<YeoyuNativeExports>("yeoyu-native");
    cachedNativeCore = mod?.YeoyuCore ?? null;
  } catch {
    cachedNativeCore = null;
  }
  return cachedNativeCore;
}

function parseCoreError(raw: unknown): YeoyuCoreError {
  if (raw instanceof YeoyuCoreError) return raw;
  const text = raw instanceof Error ? raw.message : String(raw);
  try {
    const parsed = JSON.parse(text) as { code?: unknown; message?: unknown };
    if (typeof parsed?.code === "string" && typeof parsed?.message === "string") {
      return new YeoyuCoreError(parsed.code, parsed.message);
    }
  } catch {
    // Plain error string.
  }
  return new YeoyuCoreError("browser.core_error", text);
}

function withCancellation<T>(task: Promise<T>, options?: InvokeOptions): Promise<T> {
  if (!options?.signal && !options?.timeoutMs) return task;
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const cleanup = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      options?.signal?.removeEventListener("abort", onAbort);
    };
    const finishResolve = (value: T) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };
    const finishReject = (error: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };
    const onAbort = () => {
      finishReject(new YeoyuCoreError("browser.cancelled", "command aborted"));
    };
    if (options?.signal?.aborted) {
      onAbort();
      return;
    }
    options?.signal?.addEventListener("abort", onAbort, { once: true });
    if (options?.timeoutMs && options.timeoutMs > 0) {
      timer = setTimeout(() => {
        finishReject(new YeoyuCoreError("browser.timeout", `command timed out after ${options.timeoutMs}ms`));
      }, options.timeoutMs);
    }
    task.then(finishResolve, finishReject);
  });
}

export async function invokeCore<T>(
  command: string,
  input: unknown,
  options?: InvokeOptions
): Promise<T> {
  const payload = JSON.stringify(input ?? {});
  const nativeCore = getNativeCore();
  if (nativeCore) {
    return withCancellation(
      Promise.resolve().then(() => {
        try {
          const out = nativeCore.invoke(command, payload);
          return JSON.parse(out) as T;
        } catch (error) {
          throw parseCoreError(error);
        }
      }),
      options
    );
  }
  return withCancellation(
    host
      .call("yeoyu.core", { command, payload }, options?.timeoutMs ? { timeout: options.timeoutMs } : undefined)
      .then((raw) => {
        const text = typeof raw === "string" ? raw : JSON.stringify(raw);
        const envelope = JSON.parse(text) as { ok?: T; err?: { code?: string; message?: string } };
        if (envelope && typeof envelope === "object" && "err" in envelope && envelope.err) {
          throw new YeoyuCoreError(
            envelope.err.code ?? "browser.core_error",
            envelope.err.message ?? "yeoyu-core command failed"
          );
        }
        if (envelope && typeof envelope === "object" && "ok" in envelope) {
          return envelope.ok as T;
        }
        return envelope as unknown as T;
      })
      .catch((error) => {
        throw parseCoreError(error);
      }),
    options
  );
}

export function ready(): Promise<void> {
  return Promise.resolve();
}

export const browserSnapshot = (input: BrowserSnapshotInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("browserSnapshot", input, options);
export const workArchiveExport = (input: WorkArchiveExportInput, options?: InvokeOptions) =>
  invokeCore<WorkArchiveExportOutput>("workArchiveExport", input, options);
export const workArchivePreview = (input: WorkArchivePreviewInput, options?: InvokeOptions) =>
  invokeCore<WorkArchivePreview>("workArchivePreview", input, options);
export const workArchivePrepare = (input: WorkArchivePrepareInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("workArchivePrepare", input, options);
export const workArchiveImport = (input: WorkArchiveImportInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("workArchiveImport", input, options);
export const workspaceCreate = (input: WorkspaceCreateInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("workspaceCreate", input, options);
export const workspaceActivate = (input: WorkspaceIdInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("workspaceActivate", input, options);
export const workspaceRename = (input: WorkspaceRenameInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("workspaceRename", input, options);
export const workspaceRemove = (input: WorkspaceIdInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("workspaceRemove", input, options);
export const workspaceMove = (input: WorkspaceMoveInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("workspaceMove", input, options);
export const tabCreate = (input: TabCreateInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("tabCreate", input, options);
export const tabOpenExternal = (input: TabOpenExternalInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("tabOpenExternal", input, options);
export const tabActivate = (input: TabIdInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("tabActivate", input, options);
export const tabClose = (input: TabCloseInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("tabClose", input, options);
export const tabsHidden = (input: TabsHiddenInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("tabsHidden", input, options);
export const tabReset = (input: TabIdInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("tabReset", input, options);
export const tabRename = (input: TabRenameInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("tabRename", input, options);
export const tabNavigated = (input: TabNavigatedInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("tabNavigated", input, options);
export const tabSetFavorite = (input: TabFavoriteInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("tabSetFavorite", input, options);
export const tabSetPinned = (input: TabPinnedInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("tabSetPinned", input, options);
export const tabMove = (input: TabMoveInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("tabMove", input, options);
export const tabSetWorkspace = (input: TabWorkspaceInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("tabSetWorkspace", input, options);
export const snapshotRestore = (input: SnapshotRestoreInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("snapshotRestore", input, options);
export const keymapSet = (input: KeymapSetInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("keymapSet", input, options);
export const keymapDefaults = (input: BrowserSnapshotInput, options?: InvokeOptions) =>
  invokeCore<KeymapSetInput>("keymapDefaults", input, options);
export const bookmarkCreate = (input: BookmarkCreateInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("bookmarkCreate", input, options);
export const bookmarkUpdate = (input: BookmarkUpdateInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("bookmarkUpdate", input, options);
export const bookmarkRemove = (input: BookmarkIdInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("bookmarkRemove", input, options);
export const bookmarkMove = (input: BookmarkMoveInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("bookmarkMove", input, options);
export const bookmarkOpen = (input: BookmarkOpenInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("bookmarkOpen", input, options);
export const bookmarkSetFolder = (input: BookmarkSetFolderInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("bookmarkSetFolder", input, options);
export const bookmarkFolderCreate = (input: BookmarkFolderCreateInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("bookmarkFolderCreate", input, options);
export const bookmarkFolderRename = (input: BookmarkFolderRenameInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("bookmarkFolderRename", input, options);
export const bookmarkFolderSetParent = (input: BookmarkFolderSetParentInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("bookmarkFolderSetParent", input, options);
export const bookmarkFolderRemove = (input: BookmarkFolderIdInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("bookmarkFolderRemove", input, options);
export const splitGroupSave = (input: SplitGroupSaveInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("splitGroupSave", input, options);
export const splitGroupRemove = (input: SplitGroupIdInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("splitGroupRemove", input, options);
export const syncPutBookmark = (input: SyncPutBookmarkInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("syncPutBookmark", input, options);
export const syncPutFolder = (input: SyncPutFolderInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("syncPutFolder", input, options);
export const syncRemoveBookmark = (input: SyncRemoveItemInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("syncRemoveBookmark", input, options);
export const syncRemoveFolder = (input: SyncRemoveItemInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("syncRemoveFolder", input, options);
export const syncMoveBookmark = (input: SyncMoveBookmarkInput, options?: InvokeOptions) =>
  invokeCore<Snapshot>("syncMoveBookmark", input, options);
