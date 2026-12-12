// ── unikit generated ────────────────────────────────────────
// File:   types.ts
// Source: schema.json (single source of truth for this file)
// Regen:  unikit codegen --config unikit.json
// Stage:  rust-probe schema → ts renderer
// DO NOT EDIT — changes will be overwritten and fail codegen --check.
// ────────────────────────────────────────────────────────────

export type { EngineClient, UnikitError } from '@unikit-bridge/rustra/types';
export { UnikitCommandError } from '@unikit-bridge/rustra/types';

export type Workspace = {
  id: string;
  contextKey?: string;
  name: string;
  /** Space tint as #rrggbb. Empty means "follow the appearance hue" — the default space stays appearance-colored so existing snapshots keep their look; created spaces pick from the palette round-robin. */
  color?: string;
  /** The space's most recently used tab; activate_workspace reopens the space where the user left off (Arc's working-set behavior). Dangling values are rejected on restore like the other active pointers. */
  lastActiveTabId?: string | null;
};

export type Tab = {
  id: string;
  workspaceId: string;
  url: string;
  title: string;
  /** User-assigned label that survives navigation; display prefers it over the page title. Navigating to a different URL releases it, reloads and title churn on the same URL keep it. */
  customTitle?: string;
  /** Favorites appear in every space without changing the selected space. Older snapshots restore without the field as non-favorites. */
  favorite?: boolean;
  /** Pinned tabs keep their own section under favorites, per space. */
  pinned?: boolean;
  /** Sidebar web panels render this tab in the sidebar instead of the content area; a panel never becomes the active tab. Older snapshots restore without the field as ordinary tabs. */
  panel?: boolean;
  /** Private tabs run engine-private sessions and never persist: the controller strips them from saved copies and restore drops them. */
  private?: boolean;
  /** The persistent sidebar item owning this tab, independent of its live URL. */
  bookmarkId?: string;
  /** Saved destination, independent of navigation in the live session. */
  homeUrl?: string;
  homeTitle?: string;
  /** The saved row remains while its browser session is closed. */
  suspended?: boolean;
  /** Last touch in epoch ms; drives the Today/Earlier split (12h archive). */
  updatedAt?: number | bigint;
};

export type Bookmark = {
  id: string;
  /** Empty only in legacy snapshots, assigned to a Space during restore. */
  workspaceId?: string;
  title: string;
  url: string;
  folderId?: string;
};

export type BookmarkFolder = {
  id: string;
  workspaceId?: string;
  title: string;
  /** "" is a space-root folder; otherwise another bookmark_folders ID in the same space. Old snapshots without the field restore as root folders. */
  parentFolderId?: string;
};

export type SplitGroup = {
  id: string;
  workspaceId?: string;
  name: string;
  /** "horizontal" (side by side) or "vertical" (stacked). */
  orientation: string;
  /** Share of the first pane in thousandths, always 250..=750 so the value matches the runtime clamp in the address bar UI. */
  ratioMilli: number;
  firstTitle: string;
  firstUrl: string;
  secondTitle: string;
  secondUrl: string;
  extraPanes?: SavedPane[];
  crossRatioMilli?: number;
};

export type SavedPane = {
  title: string;
  url: string;
};

export type KeyBinding = {
  key: string;
  meta: boolean;
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  command: string;
};

export type BookmarkCreateInput = {
  title: string;
  url: string;
  folderId: string;
};

export type Snapshot = {
  version: number;
  revision: number;
  nextSpaceOrdinal?: number | bigint;
  /** The native incoming-link queue acknowledges FIFO deliveries only after this snapshot is durable. Its head may replay across a bridge restart. */
  lastExternalRequestId?: string;
  workspaces: Workspace[];
  tabs: Tab[];
  bookmarks?: Bookmark[];
  bookmarkFolders?: BookmarkFolder[];
  splitGroups?: SplitGroup[];
  activeWorkspaceId: string;
  activeTabId?: string | null;
  keyBindings: KeyBinding[];
  /** Once migrated, explicitly customized shortcuts are never remapped. */
  keymapVersion?: number;
};

export type BookmarkFolderCreateInput = {
  title: string;
  /** "" creates a space-root folder; otherwise nests under an existing folder in the active workspace. */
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
  /** "" moves the folder to the space root. */
  parentFolderId: string;
};

export type BookmarkMoveInput = {
  bookmarkId: string;
  index: number;
};

export type BookmarkOpenInput = {
  bookmarkId: string;
  reuseTabId: string;
  /** Older clients omit the field; absent means an ordinary open. */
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
  /** Older clients omit the field; absent means an ordinary tab. */
  private?: boolean;
  /** Sidebar web panel: a background tab the sidebar renders instead of the content area. Absent means an ordinary tab. */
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
  workspaceId?: string | null;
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
