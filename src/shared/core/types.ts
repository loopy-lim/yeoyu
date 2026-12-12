export interface CoreErrorPayload {
  code: string;
  message: string;
}

export class YeoyuCoreError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "YeoyuCoreError";
    this.code = code;
  }
}

export interface InvokeOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export type Workspace = {
  id: string;
  contextKey?: string;
  name: string;
  color?: string;
  lastActiveTabId?: string | null;
};

export type Tab = {
  id: string;
  workspaceId: string;
  url: string;
  title: string;
  customTitle?: string;
  favorite?: boolean;
  pinned?: boolean;
  panel?: boolean;
  private?: boolean;
  bookmarkId?: string;
  homeUrl?: string;
  homeTitle?: string;
  suspended?: boolean;
  updatedAt?: number | bigint;
};

export type Bookmark = {
  id: string;
  workspaceId?: string;
  title: string;
  url: string;
  folderId?: string;
};

export type BookmarkFolder = {
  id: string;
  workspaceId?: string;
  title: string;
  parentFolderId?: string;
};

export type SavedPane = {
  title: string;
  url: string;
};

export type SplitGroup = {
  id: string;
  workspaceId?: string;
  name: string;
  orientation: string;
  ratioMilli: number;
  firstTitle: string;
  firstUrl: string;
  secondTitle: string;
  secondUrl: string;
  extraPanes?: SavedPane[];
  crossRatioMilli?: number;
};

export type KeyBinding = {
  key: string;
  meta: boolean;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  command: string;
};

export type Snapshot = {
  version: number;
  revision: number;
  nextSpaceOrdinal?: number | bigint;
  lastExternalRequestId?: string;
  workspaces: Workspace[];
  tabs: Tab[];
  bookmarks?: Bookmark[];
  bookmarkFolders?: BookmarkFolder[];
  splitGroups?: SplitGroup[];
  activeWorkspaceId: string;
  activeTabId?: string | null;
  keyBindings: KeyBinding[];
  keymapVersion?: number;
};

export type BookmarkCreateInput = {
  title: string;
  url: string;
  folderId: string;
};

export type BookmarkFolderCreateInput = {
  title: string;
  parentFolderId: string;
};

export type BookmarkFolderIdInput = {
  folderId: string;
};

export type BookmarkFolderRenameInput = {
  folderId: string;
  title: string;
};

export type BookmarkFolderSetParentInput = {
  folderId: string;
  parentFolderId: string;
};

export type BookmarkMoveInput = {
  bookmarkId: string;
  index: number;
};

export type BookmarkOpenInput = {
  bookmarkId: string;
  reuseTabId: string;
  private?: boolean;
};

export type BookmarkIdInput = {
  bookmarkId: string;
};

export type BookmarkSetFolderInput = {
  bookmarkId: string;
  folderId: string;
};

export type BookmarkUpdateInput = {
  bookmarkId: string;
  title: string;
  url: string;
};

export type BrowserSnapshotInput = Record<string, unknown>;

export type KeymapSetInput = {
  bindings: KeyBinding[];
};

export type SnapshotRestoreInput = {
  json: string;
};

export type SplitGroupIdInput = {
  splitGroupId: string;
};

export type SplitGroupSaveInput = {
  splitGroupId?: string | null;
  name: string;
  orientation: string;
  ratioMilli: number;
  workspaceId: string;
  paneIds: string[];
  crossRatioMilli: number;
};

export type SyncMoveBookmarkInput = {
  workspaceId: string;
  bookmarkId: string;
  index: number;
};

export type SyncPutBookmarkInput = {
  workspaceId: string;
  bookmarkId: string;
  title: string;
  url: string;
  folderId: string;
};

export type SyncPutFolderInput = {
  workspaceId: string;
  folderId: string;
  title: string;
  parentFolderId: string;
};

export type SyncRemoveItemInput = {
  workspaceId: string;
  itemId: string;
};

export type TabIdInput = {
  tabId: string;
};

export type TabCloseInput = {
  tabId: string;
  returnToTabId?: string | null;
  excludedTabIds?: string[] | null;
};

export type TabCreateInput = {
  workspaceId: string;
  url: string;
  private?: boolean;
  panel?: boolean;
};

export type TabMoveInput = {
  tabId: string;
  index: number;
};

export type TabNavigatedInput = {
  tabId: string;
  url: string;
  title: string;
};

export type TabOpenExternalInput = {
  requestId: string;
  url: string;
};

export type TabRenameInput = {
  tabId: string;
  title: string;
};

export type TabFavoriteInput = {
  tabId: string;
  favorite: boolean;
};

export type TabPinnedInput = {
  tabId: string;
  pinned: boolean;
  folderId?: string | null;
};

export type TabWorkspaceInput = {
  tabId: string;
  workspaceId: string;
};

export type TabsHiddenInput = {
  tabIds: string[];
};

export type WorkArchiveExportInput = {
  presentation?: string | null;
};

export type WorkArchiveExportOutput = {
  json: string;
};

export type WorkArchiveImportInput = {
  json: string;
  includeFavorites: boolean;
  restoreKeymap: boolean;
  expectedRevision: number;
};

export type WorkArchivePrepareInput = {
  json: string;
  includeFavorites: boolean;
  restoreKeymap: boolean;
};

export type WorkArchivePreviewInput = {
  json: string;
};

export type WorkArchivePreview = {
  spaces: number;
  tabs: number;
  bookmarks: number;
  folders: number;
  favorites: number;
  duplicateUrls: number;
  hasKeyBindings: boolean;
  presentation?: string | null;
};

export type WorkspaceIdInput = {
  workspaceId: string;
  excludedTabIds?: string[] | null;
};

export type WorkspaceCreateInput = {
  name: string;
};

export type WorkspaceMoveInput = {
  workspaceId: string;
  index: number;
};

export type WorkspaceRenameInput = {
  workspaceId: string;
  name: string;
};
