// ── unikit generated ────────────────────────────────────────
// File:   frame-registry.ts
// Source: schema.json (single source of truth for this file)
// Regen:  unikit codegen --config unikit.json
// Stage:  schema → ts codec renderer
// DO NOT EDIT — changes will be overwritten and fail codegen --check.
// ────────────────────────────────────────────────────────────

import { bookmarkCreateCodec, bookmarkFolderCreateCodec, bookmarkFolderRemoveCodec, bookmarkFolderRenameCodec, bookmarkFolderSetParentCodec, bookmarkMoveCodec, bookmarkOpenCodec, bookmarkRemoveCodec, bookmarkSetFolderCodec, bookmarkUpdateCodec, browserSnapshotCodec, keymapDefaultsCodec, keymapSetCodec, snapshotRestoreCodec, splitGroupRemoveCodec, splitGroupSaveCodec, syncMoveBookmarkCodec, syncPutBookmarkCodec, syncPutFolderCodec, syncRemoveBookmarkCodec, syncRemoveFolderCodec, tabActivateCodec, tabCloseComplexCodec, tabCreateCodec, tabMoveCodec, tabNavigatedCodec, tabOpenExternalCodec, tabRenameCodec, tabResetCodec, tabSetFavoriteCodec, tabSetPinnedCodec, tabSetWorkspaceCodec, tabsHiddenCodec, workArchiveExportCodec, workArchiveImportCodec, workArchivePrepareCodec, workArchivePreviewCodec, workspaceActivateComplexCodec, workspaceCreateCodec, workspaceMoveCodec, workspaceRemoveComplexCodec, workspaceRenameCodec } from './frame-codecs.js';

export const frameRegistry = new Map<string, import('@unikit-bridge/rustra/types').FrameCodec<any, any>>([
  // route: postcard
  ['bookmarkCreate', bookmarkCreateCodec],
  // route: postcard
  ['bookmarkFolderCreate', bookmarkFolderCreateCodec],
  // route: postcard
  ['bookmarkFolderRemove', bookmarkFolderRemoveCodec],
  // route: postcard
  ['bookmarkFolderRename', bookmarkFolderRenameCodec],
  // route: postcard
  ['bookmarkFolderSetParent', bookmarkFolderSetParentCodec],
  // route: postcard
  ['bookmarkMove', bookmarkMoveCodec],
  // route: postcard
  ['bookmarkOpen', bookmarkOpenCodec],
  // route: postcard
  ['bookmarkRemove', bookmarkRemoveCodec],
  // route: postcard
  ['bookmarkSetFolder', bookmarkSetFolderCodec],
  // route: postcard
  ['bookmarkUpdate', bookmarkUpdateCodec],
  // route: postcard
  ['browserSnapshot', browserSnapshotCodec],
  // route: postcard
  ['keymapDefaults', keymapDefaultsCodec],
  // route: postcard
  ['keymapSet', keymapSetCodec],
  // route: postcard
  ['snapshotRestore', snapshotRestoreCodec],
  // route: postcard
  ['splitGroupRemove', splitGroupRemoveCodec],
  // route: postcard
  ['splitGroupSave', splitGroupSaveCodec],
  // route: postcard
  ['syncMoveBookmark', syncMoveBookmarkCodec],
  // route: postcard
  ['syncPutBookmark', syncPutBookmarkCodec],
  // route: postcard
  ['syncPutFolder', syncPutFolderCodec],
  // route: postcard
  ['syncRemoveBookmark', syncRemoveBookmarkCodec],
  // route: postcard
  ['syncRemoveFolder', syncRemoveFolderCodec],
  // route: postcard
  ['tabActivate', tabActivateCodec],
  // route: complex
  ['tabClose', tabCloseComplexCodec],
  // route: postcard
  ['tabCreate', tabCreateCodec],
  // route: postcard
  ['tabMove', tabMoveCodec],
  // route: postcard
  ['tabNavigated', tabNavigatedCodec],
  // route: postcard
  ['tabOpenExternal', tabOpenExternalCodec],
  // route: postcard
  ['tabRename', tabRenameCodec],
  // route: postcard
  ['tabReset', tabResetCodec],
  // route: postcard
  ['tabSetFavorite', tabSetFavoriteCodec],
  // route: postcard
  ['tabSetPinned', tabSetPinnedCodec],
  // route: postcard
  ['tabSetWorkspace', tabSetWorkspaceCodec],
  // route: postcard
  ['tabsHidden', tabsHiddenCodec],
  // route: postcard
  ['workArchiveExport', workArchiveExportCodec],
  // route: postcard
  ['workArchiveImport', workArchiveImportCodec],
  // route: postcard
  ['workArchivePrepare', workArchivePrepareCodec],
  // route: postcard
  ['workArchivePreview', workArchivePreviewCodec],
  // route: complex
  ['workspaceActivate', workspaceActivateComplexCodec],
  // route: postcard
  ['workspaceCreate', workspaceCreateCodec],
  // route: postcard
  ['workspaceMove', workspaceMoveCodec],
  // route: complex
  ['workspaceRemove', workspaceRemoveComplexCodec],
  // route: postcard
  ['workspaceRename', workspaceRenameCodec],
]);
