pub mod archive;
pub mod domain;

use std::sync::{Mutex, OnceLock};

use domain::{BrowserState, KeyBinding, Snapshot};
use unikit_bridge::ffi::FfiFormat;
use unikit_bridge::prelude::*;

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
pub struct BrowserSnapshotInput {}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceCreateInput {
    pub name: String,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct TabCreateInput {
    pub workspace_id: String,
    pub url: String,
    /// Older clients omit the field; absent means an ordinary tab.
    #[serde(default)]
    pub private: bool,
    /// Sidebar web panel: a background tab the sidebar renders instead of
    /// the content area. Absent means an ordinary tab.
    #[serde(default)]
    pub panel: bool,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct TabOpenExternalInput {
    pub workspace_id: Option<String>,
    pub request_id: String,
    pub url: String,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct TabIdInput {
    pub tab_id: String,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct TabCloseInput {
    pub tab_id: String,
    pub return_to_tab_id: Option<String>,
    pub excluded_tab_ids: Option<Vec<String>>,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct TabsHiddenInput {
    pub tab_ids: Vec<String>,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct TabRenameInput {
    pub tab_id: String,
    pub title: String,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct TabNavigatedInput {
    pub tab_id: String,
    pub url: String,
    pub title: String,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct TabFavoriteInput {
    pub tab_id: String,
    pub favorite: bool,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct TabPinnedInput {
    pub tab_id: String,
    pub pinned: bool,
    pub folder_id: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct TabMoveInput {
    pub tab_id: String,
    pub index: u32,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct TabWorkspaceInput {
    pub tab_id: String,
    pub workspace_id: String,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceIdInput {
    pub workspace_id: String,
    pub excluded_tab_ids: Option<Vec<String>>,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceRenameInput {
    pub workspace_id: String,
    pub name: String,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceMoveInput {
    pub workspace_id: String,
    pub index: u32,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
pub struct SnapshotRestoreInput {
    pub json: String,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
pub struct KeymapSetInput {
    pub bindings: Vec<KeyBinding>,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkCreateInput {
    pub title: String,
    pub url: String,
    // "" = root; an existing bookmark folder ID otherwise.
    pub folder_id: String,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkUpdateInput {
    pub bookmark_id: String,
    pub title: String,
    pub url: String,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkIdInput {
    pub bookmark_id: String,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkMoveInput {
    pub bookmark_id: String,
    pub index: u32,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkFolderCreateInput {
    pub title: String,
    /// "" creates a space-root folder; otherwise nests under an existing
    /// folder in the active workspace.
    pub parent_folder_id: String,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SplitGroupSaveInput {
    // None creates a group in the active workspace; Some updates in place.
    pub split_group_id: Option<String>,
    pub name: String,
    // "horizontal" or "vertical".
    pub orientation: String,
    // First pane share in thousandths, 250..=750.
    pub ratio_milli: u32,
    pub workspace_id: String,
    pub pane_ids: Vec<String>,
    pub cross_ratio_milli: u32,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SplitGroupIdInput {
    pub split_group_id: String,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkFolderRenameInput {
    pub folder_id: String,
    pub title: String,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkFolderSetParentInput {
    pub folder_id: String,
    /// "" moves the folder to the space root.
    pub parent_folder_id: String,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkFolderIdInput {
    pub folder_id: String,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkSetFolderInput {
    pub bookmark_id: String,
    pub folder_id: String,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkOpenInput {
    pub bookmark_id: String,
    pub reuse_tab_id: String,
    /// Older clients omit the field; absent means an ordinary open.
    #[serde(default)]
    pub private: bool,
}

#[command]
pub fn bookmark_open(input: BookmarkOpenInput) -> Result<Snapshot> {
    if input.private {
        lock_state()?.open_bookmark_in_private(&input.bookmark_id)
    } else {
        lock_state()?.open_bookmark(&input.bookmark_id, &input.reuse_tab_id)
    }
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct WorkArchiveExportInput {
    pub presentation: Option<String>,
}
#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct WorkArchiveExportOutput {
    pub json: String,
}
#[derive(Debug, Serialize, Deserialize, JsonSchema)]
pub struct WorkArchivePreviewInput {
    pub json: String,
}
#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct WorkArchivePrepareInput {
    pub json: String,
    pub include_favorites: bool,
    pub restore_keymap: bool,
}
#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct WorkArchiveImportInput {
    pub json: String,
    pub include_favorites: bool,
    pub restore_keymap: bool,
    pub expected_revision: u32,
}
#[command]
pub fn work_archive_export(input: WorkArchiveExportInput) -> Result<WorkArchiveExportOutput> {
    let json = lock_state()?.work_archive_export(input.presentation)?;
    Ok(WorkArchiveExportOutput { json })
}
#[command]
pub fn work_archive_preview(input: WorkArchivePreviewInput) -> Result<archive::WorkArchivePreview> {
    lock_state()?.work_archive_preview(&input.json)
}
#[command]
pub fn work_archive_prepare(input: WorkArchivePrepareInput) -> Result<Snapshot> {
    lock_state()?.work_archive_prepare(&input.json, input.include_favorites, input.restore_keymap)
}
#[command]
pub fn work_archive_import(input: WorkArchiveImportInput) -> Result<Snapshot> {
    lock_state()?.work_archive_import(
        &input.json,
        input.include_favorites,
        input.restore_keymap,
        input.expected_revision,
    )
}

static STATE: OnceLock<Mutex<BrowserState>> = OnceLock::new();
fn state() -> &'static Mutex<BrowserState> {
    STATE.get_or_init(|| Mutex::new(BrowserState::default()))
}
fn lock_state() -> Result<std::sync::MutexGuard<'static, BrowserState>> {
    state().lock().map_err(|_| {
        UnikitError::custom(
            "browser.state_unavailable",
            "browser state lock is poisoned",
        )
    })
}

#[command]
pub fn browser_snapshot(_: BrowserSnapshotInput) -> Result<Snapshot> {
    Ok(lock_state()?.snapshot())
}
#[command]
pub fn workspace_create(input: WorkspaceCreateInput) -> Result<Snapshot> {
    lock_state()?.create_workspace(&input.name)
}
#[command]
pub fn tab_create(input: TabCreateInput) -> Result<Snapshot> {
    if input.panel {
        lock_state()?.create_panel_tab(&input.workspace_id, &input.url, input.private)
    } else if input.private {
        lock_state()?.create_private_tab(&input.workspace_id, &input.url)
    } else {
        lock_state()?.create_tab(&input.workspace_id, &input.url)
    }
}
#[command]
pub fn tab_open_external(input: TabOpenExternalInput) -> Result<Snapshot> {
    lock_state()?.open_external_in(&input.request_id, &input.url, input.workspace_id.as_deref())
}
#[command]
pub fn tab_activate(input: TabIdInput) -> Result<Snapshot> {
    lock_state()?.activate_tab(&input.tab_id)
}
#[command]
pub fn tab_close(input: TabCloseInput) -> Result<Snapshot> {
    lock_state()?.close_tab_excluding(
        &input.tab_id,
        input.return_to_tab_id.as_deref(),
        input.excluded_tab_ids.as_deref().unwrap_or_default(),
    )
}
#[command]
pub fn tabs_hidden(input: TabsHiddenInput) -> Result<Snapshot> {
    lock_state()?.tabs_hidden(&input.tab_ids)
}
#[command]
pub fn tab_reset(input: TabIdInput) -> Result<Snapshot> {
    lock_state()?.reset_tab(&input.tab_id)
}
#[command]
pub fn tab_rename(input: TabRenameInput) -> Result<Snapshot> {
    lock_state()?.rename_tab(&input.tab_id, &input.title)
}
#[command]
pub fn tab_navigated(input: TabNavigatedInput) -> Result<Snapshot> {
    lock_state()?.navigate_tab(&input.tab_id, &input.url, &input.title)
}
#[command]
pub fn tab_set_favorite(input: TabFavoriteInput) -> Result<Snapshot> {
    lock_state()?.set_tab_favorite(&input.tab_id, input.favorite)
}
#[command]
pub fn tab_set_pinned(input: TabPinnedInput) -> Result<Snapshot> {
    if let Some(folder) = input.folder_id.filter(|_| input.pinned) {
        return lock_state()?.pin_tab_to_folder(&input.tab_id, &folder);
    }
    lock_state()?.set_tab_pinned(&input.tab_id, input.pinned)
}
#[command]
pub fn tab_move(input: TabMoveInput) -> Result<Snapshot> {
    lock_state()?.move_tab(&input.tab_id, input.index as usize)
}
#[command]
pub fn tab_set_workspace(input: TabWorkspaceInput) -> Result<Snapshot> {
    lock_state()?.set_tab_workspace(&input.tab_id, &input.workspace_id)
}
#[command]
pub fn workspace_activate(input: WorkspaceIdInput) -> Result<Snapshot> {
    lock_state()?.activate_workspace_excluding(
        &input.workspace_id,
        input.excluded_tab_ids.as_deref().unwrap_or_default(),
    )
}
#[command]
pub fn workspace_rename(input: WorkspaceRenameInput) -> Result<Snapshot> {
    lock_state()?.rename_workspace(&input.workspace_id, &input.name)
}
#[command]
pub fn workspace_remove(input: WorkspaceIdInput) -> Result<Snapshot> {
    lock_state()?.remove_workspace_excluding(
        &input.workspace_id,
        input.excluded_tab_ids.as_deref().unwrap_or_default(),
    )
}
#[command]
pub fn workspace_move(input: WorkspaceMoveInput) -> Result<Snapshot> {
    lock_state()?.reorder_workspace(&input.workspace_id, input.index)
}
#[command]
pub fn snapshot_restore(input: SnapshotRestoreInput) -> Result<Snapshot> {
    lock_state()?.restore(&input.json)
}
#[command]
pub fn keymap_defaults(_input: BrowserSnapshotInput) -> Result<KeymapSetInput> {
    Ok(KeymapSetInput {
        bindings: domain::default_key_bindings(),
    })
}
#[command]
pub fn keymap_set(input: KeymapSetInput) -> Result<Snapshot> {
    lock_state()?.set_keymap(input.bindings)
}
#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SyncPutBookmarkInput {
    pub workspace_id: String,
    pub bookmark_id: String,
    pub title: String,
    pub url: String,
    pub folder_id: String,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SyncPutFolderInput {
    pub workspace_id: String,
    pub folder_id: String,
    pub title: String,
    pub parent_folder_id: String,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SyncRemoveItemInput {
    pub workspace_id: String,
    pub item_id: String,
}

#[derive(Debug, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SyncMoveBookmarkInput {
    pub workspace_id: String,
    pub bookmark_id: String,
    pub index: u32,
}

#[command]
pub fn sync_put_bookmark(input: SyncPutBookmarkInput) -> Result<Snapshot> {
    lock_state()?.sync_put_bookmark(
        &input.workspace_id,
        &input.bookmark_id,
        &input.title,
        &input.url,
        &input.folder_id,
    )
}
#[command]
pub fn sync_put_folder(input: SyncPutFolderInput) -> Result<Snapshot> {
    lock_state()?.sync_put_folder(
        &input.workspace_id,
        &input.folder_id,
        &input.title,
        &input.parent_folder_id,
    )
}
#[command]
pub fn sync_remove_bookmark(input: SyncRemoveItemInput) -> Result<Snapshot> {
    lock_state()?.sync_remove_bookmark(&input.workspace_id, &input.item_id)
}
#[command]
pub fn sync_remove_folder(input: SyncRemoveItemInput) -> Result<Snapshot> {
    lock_state()?.sync_remove_folder(&input.workspace_id, &input.item_id)
}
#[command]
pub fn sync_move_bookmark(input: SyncMoveBookmarkInput) -> Result<Snapshot> {
    lock_state()?.sync_move_bookmark(&input.workspace_id, &input.bookmark_id, input.index)
}

#[command]
pub fn bookmark_create(input: BookmarkCreateInput) -> Result<Snapshot> {
    lock_state()?.create_bookmark(&input.title, &input.url, &input.folder_id)
}
#[command]
pub fn bookmark_update(input: BookmarkUpdateInput) -> Result<Snapshot> {
    lock_state()?.update_bookmark(&input.bookmark_id, &input.title, &input.url)
}
#[command]
pub fn bookmark_remove(input: BookmarkIdInput) -> Result<Snapshot> {
    lock_state()?.remove_bookmark(&input.bookmark_id)
}
#[command]
pub fn bookmark_move(input: BookmarkMoveInput) -> Result<Snapshot> {
    lock_state()?.move_bookmark(&input.bookmark_id, input.index)
}
#[command]
pub fn bookmark_folder_create(input: BookmarkFolderCreateInput) -> Result<Snapshot> {
    lock_state()?.create_bookmark_folder(&input.title, &input.parent_folder_id)
}
#[command]
pub fn bookmark_folder_rename(input: BookmarkFolderRenameInput) -> Result<Snapshot> {
    lock_state()?.rename_bookmark_folder(&input.folder_id, &input.title)
}
#[command]
pub fn bookmark_folder_set_parent(input: BookmarkFolderSetParentInput) -> Result<Snapshot> {
    lock_state()?.set_bookmark_folder_parent(&input.folder_id, &input.parent_folder_id)
}
#[command]
pub fn bookmark_folder_remove(input: BookmarkFolderIdInput) -> Result<Snapshot> {
    lock_state()?.remove_bookmark_folder(&input.folder_id)
}
#[command]
pub fn bookmark_set_folder(input: BookmarkSetFolderInput) -> Result<Snapshot> {
    lock_state()?.set_bookmark_folder(&input.bookmark_id, &input.folder_id)
}
#[command]
pub fn split_group_save(input: SplitGroupSaveInput) -> Result<Snapshot> {
    lock_state()?.save_live_split(input)
}
#[command]
pub fn split_group_remove(input: SplitGroupIdInput) -> Result<Snapshot> {
    lock_state()?.remove_split_group(&input.split_group_id)
}

static PACKAGE: OnceLock<Package> = OnceLock::new();
pub fn browser_package() -> Package {
    PACKAGE
        .get_or_init(|| {
            let package = register!(
                Package::builder("workspace.browser"),
                browser_snapshot,
                work_archive_export,
                work_archive_preview,
                work_archive_prepare,
                work_archive_import,
                workspace_create,
                tab_create,
                tab_open_external,
                tab_activate,
                tab_close,
                tab_navigated,
                tab_set_favorite,
                tab_set_pinned,
                tab_move,
                tab_set_workspace,
                workspace_activate,
                workspace_rename,
                workspace_remove,
                workspace_move,
                snapshot_restore,
                keymap_set,
                keymap_defaults,
                bookmark_create,
                bookmark_update,
                bookmark_remove,
                bookmark_move,
                bookmark_folder_create,
                bookmark_folder_rename,
                bookmark_folder_set_parent,
                bookmark_folder_remove,
                bookmark_set_folder,
                tab_reset,
                bookmark_open,
                split_group_save,
                split_group_remove,
                tab_rename,
                sync_put_bookmark,
                sync_put_folder,
                sync_remove_bookmark,
                sync_remove_folder,
                sync_move_bookmark,
                tabs_hidden
            )
            .build();
            package.register_ffi_with_default(FfiFormat::Json);
            package
        })
        .clone()
}

unikit_bridge::native_entry!(browser_package);
