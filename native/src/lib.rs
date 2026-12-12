pub mod archive;
pub mod domain;
pub mod error;
#[cfg(target_os = "android")]
mod jni_bridge;

use std::sync::{Mutex, OnceLock};

use domain::{BrowserState, KeyBinding, Snapshot};
pub use error::{CoreError, Result};
use serde::{Deserialize, Serialize, de::DeserializeOwned};

#[derive(Debug, Default, Serialize, Deserialize)]
pub struct BrowserSnapshotInput {}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceCreateInput {
    pub name: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabCreateInput {
    pub workspace_id: String,
    pub url: String,
    #[serde(default)]
    pub private: bool,
    #[serde(default)]
    pub panel: bool,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabOpenExternalInput {
    pub request_id: String,
    pub url: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabIdInput {
    pub tab_id: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabCloseInput {
    pub tab_id: String,
    pub return_to_tab_id: Option<String>,
    pub excluded_tab_ids: Option<Vec<String>>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabsHiddenInput {
    pub tab_ids: Vec<String>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabRenameInput {
    pub tab_id: String,
    pub title: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabNavigatedInput {
    pub tab_id: String,
    pub url: String,
    pub title: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabFavoriteInput {
    pub tab_id: String,
    pub favorite: bool,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabPinnedInput {
    pub tab_id: String,
    pub pinned: bool,
    pub folder_id: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabMoveInput {
    pub tab_id: String,
    pub index: u32,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabWorkspaceInput {
    pub tab_id: String,
    pub workspace_id: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceIdInput {
    pub workspace_id: String,
    pub excluded_tab_ids: Option<Vec<String>>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceRenameInput {
    pub workspace_id: String,
    pub name: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceMoveInput {
    pub workspace_id: String,
    pub index: u32,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct SnapshotRestoreInput {
    pub json: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct KeymapSetInput {
    pub bindings: Vec<KeyBinding>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkCreateInput {
    pub title: String,
    pub url: String,
    pub folder_id: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkUpdateInput {
    pub bookmark_id: String,
    pub title: String,
    pub url: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkIdInput {
    pub bookmark_id: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkMoveInput {
    pub bookmark_id: String,
    pub index: u32,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkFolderCreateInput {
    pub title: String,
    pub parent_folder_id: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SplitGroupSaveInput {
    pub split_group_id: Option<String>,
    pub name: String,
    pub orientation: String,
    pub ratio_milli: u32,
    pub workspace_id: String,
    pub pane_ids: Vec<String>,
    pub cross_ratio_milli: u32,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SplitGroupIdInput {
    pub split_group_id: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkFolderRenameInput {
    pub folder_id: String,
    pub title: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkFolderSetParentInput {
    pub folder_id: String,
    pub parent_folder_id: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkFolderIdInput {
    pub folder_id: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkSetFolderInput {
    pub bookmark_id: String,
    pub folder_id: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BookmarkOpenInput {
    pub bookmark_id: String,
    pub reuse_tab_id: String,
    #[serde(default)]
    pub private: bool,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkArchiveExportInput {
    pub presentation: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkArchiveExportOutput {
    pub json: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct WorkArchivePreviewInput {
    pub json: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkArchivePrepareInput {
    pub json: String,
    pub include_favorites: bool,
    pub restore_keymap: bool,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkArchiveImportInput {
    pub json: String,
    pub include_favorites: bool,
    pub restore_keymap: bool,
    pub expected_revision: u32,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncPutBookmarkInput {
    pub workspace_id: String,
    pub bookmark_id: String,
    pub title: String,
    pub url: String,
    pub folder_id: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncPutFolderInput {
    pub workspace_id: String,
    pub folder_id: String,
    pub title: String,
    pub parent_folder_id: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncRemoveItemInput {
    pub workspace_id: String,
    pub item_id: String,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncMoveBookmarkInput {
    pub workspace_id: String,
    pub bookmark_id: String,
    pub index: u32,
}

static STATE: OnceLock<Mutex<BrowserState>> = OnceLock::new();
fn state() -> &'static Mutex<BrowserState> {
    STATE.get_or_init(|| Mutex::new(BrowserState::default()))
}
fn lock_state() -> Result<std::sync::MutexGuard<'static, BrowserState>> {
    state().lock().map_err(|_| {
        CoreError::custom(
            "browser.state_unavailable",
            "browser state lock is poisoned",
        )
    })
}

pub fn browser_snapshot(_: BrowserSnapshotInput) -> Result<Snapshot> {
    Ok(lock_state()?.snapshot())
}
pub fn work_archive_export(input: WorkArchiveExportInput) -> Result<WorkArchiveExportOutput> {
    let json = lock_state()?.work_archive_export(input.presentation)?;
    Ok(WorkArchiveExportOutput { json })
}
pub fn work_archive_preview(input: WorkArchivePreviewInput) -> Result<archive::WorkArchivePreview> {
    lock_state()?.work_archive_preview(&input.json)
}
pub fn work_archive_prepare(input: WorkArchivePrepareInput) -> Result<Snapshot> {
    lock_state()?.work_archive_prepare(&input.json, input.include_favorites, input.restore_keymap)
}
pub fn work_archive_import(input: WorkArchiveImportInput) -> Result<Snapshot> {
    lock_state()?.work_archive_import(
        &input.json,
        input.include_favorites,
        input.restore_keymap,
        input.expected_revision,
    )
}
pub fn workspace_create(input: WorkspaceCreateInput) -> Result<Snapshot> {
    lock_state()?.create_workspace(&input.name)
}
pub fn tab_create(input: TabCreateInput) -> Result<Snapshot> {
    if input.panel {
        lock_state()?.create_panel_tab(&input.workspace_id, &input.url, input.private)
    } else if input.private {
        lock_state()?.create_private_tab(&input.workspace_id, &input.url)
    } else {
        lock_state()?.create_tab(&input.workspace_id, &input.url)
    }
}
pub fn tab_open_external(input: TabOpenExternalInput) -> Result<Snapshot> {
    lock_state()?.open_external(&input.request_id, &input.url)
}
pub fn tab_activate(input: TabIdInput) -> Result<Snapshot> {
    lock_state()?.activate_tab(&input.tab_id)
}
pub fn tab_close(input: TabCloseInput) -> Result<Snapshot> {
    lock_state()?.close_tab_excluding(
        &input.tab_id,
        input.return_to_tab_id.as_deref(),
        input.excluded_tab_ids.as_deref().unwrap_or_default(),
    )
}
pub fn tabs_hidden(input: TabsHiddenInput) -> Result<Snapshot> {
    lock_state()?.tabs_hidden(&input.tab_ids)
}
pub fn tab_reset(input: TabIdInput) -> Result<Snapshot> {
    lock_state()?.reset_tab(&input.tab_id)
}
pub fn tab_rename(input: TabRenameInput) -> Result<Snapshot> {
    lock_state()?.rename_tab(&input.tab_id, &input.title)
}
pub fn tab_navigated(input: TabNavigatedInput) -> Result<Snapshot> {
    lock_state()?.navigate_tab(&input.tab_id, &input.url, &input.title)
}
pub fn tab_set_favorite(input: TabFavoriteInput) -> Result<Snapshot> {
    lock_state()?.set_tab_favorite(&input.tab_id, input.favorite)
}
pub fn tab_set_pinned(input: TabPinnedInput) -> Result<Snapshot> {
    if let Some(folder) = input.folder_id.filter(|_| input.pinned) {
        return lock_state()?.pin_tab_to_folder(&input.tab_id, &folder);
    }
    lock_state()?.set_tab_pinned(&input.tab_id, input.pinned)
}
pub fn tab_move(input: TabMoveInput) -> Result<Snapshot> {
    lock_state()?.move_tab(&input.tab_id, input.index as usize)
}
pub fn tab_set_workspace(input: TabWorkspaceInput) -> Result<Snapshot> {
    lock_state()?.set_tab_workspace(&input.tab_id, &input.workspace_id)
}
pub fn workspace_activate(input: WorkspaceIdInput) -> Result<Snapshot> {
    lock_state()?.activate_workspace_excluding(
        &input.workspace_id,
        input.excluded_tab_ids.as_deref().unwrap_or_default(),
    )
}
pub fn workspace_rename(input: WorkspaceRenameInput) -> Result<Snapshot> {
    lock_state()?.rename_workspace(&input.workspace_id, &input.name)
}
pub fn workspace_remove(input: WorkspaceIdInput) -> Result<Snapshot> {
    lock_state()?.remove_workspace_excluding(
        &input.workspace_id,
        input.excluded_tab_ids.as_deref().unwrap_or_default(),
    )
}
pub fn workspace_move(input: WorkspaceMoveInput) -> Result<Snapshot> {
    lock_state()?.reorder_workspace(&input.workspace_id, input.index)
}
pub fn snapshot_restore(input: SnapshotRestoreInput) -> Result<Snapshot> {
    lock_state()?.restore(&input.json)
}
pub fn keymap_defaults(_input: BrowserSnapshotInput) -> Result<KeymapSetInput> {
    Ok(KeymapSetInput {
        bindings: domain::default_key_bindings(),
    })
}
pub fn keymap_set(input: KeymapSetInput) -> Result<Snapshot> {
    lock_state()?.set_keymap(input.bindings)
}
pub fn sync_put_bookmark(input: SyncPutBookmarkInput) -> Result<Snapshot> {
    lock_state()?.sync_put_bookmark(
        &input.workspace_id,
        &input.bookmark_id,
        &input.title,
        &input.url,
        &input.folder_id,
    )
}
pub fn sync_put_folder(input: SyncPutFolderInput) -> Result<Snapshot> {
    lock_state()?.sync_put_folder(
        &input.workspace_id,
        &input.folder_id,
        &input.title,
        &input.parent_folder_id,
    )
}
pub fn sync_remove_bookmark(input: SyncRemoveItemInput) -> Result<Snapshot> {
    lock_state()?.sync_remove_bookmark(&input.workspace_id, &input.item_id)
}
pub fn sync_remove_folder(input: SyncRemoveItemInput) -> Result<Snapshot> {
    lock_state()?.sync_remove_folder(&input.workspace_id, &input.item_id)
}
pub fn sync_move_bookmark(input: SyncMoveBookmarkInput) -> Result<Snapshot> {
    lock_state()?.sync_move_bookmark(&input.workspace_id, &input.bookmark_id, input.index)
}
pub fn bookmark_create(input: BookmarkCreateInput) -> Result<Snapshot> {
    lock_state()?.create_bookmark(&input.title, &input.url, &input.folder_id)
}
pub fn bookmark_update(input: BookmarkUpdateInput) -> Result<Snapshot> {
    lock_state()?.update_bookmark(&input.bookmark_id, &input.title, &input.url)
}
pub fn bookmark_remove(input: BookmarkIdInput) -> Result<Snapshot> {
    lock_state()?.remove_bookmark(&input.bookmark_id)
}
pub fn bookmark_move(input: BookmarkMoveInput) -> Result<Snapshot> {
    lock_state()?.move_bookmark(&input.bookmark_id, input.index)
}
pub fn bookmark_folder_create(input: BookmarkFolderCreateInput) -> Result<Snapshot> {
    lock_state()?.create_bookmark_folder(&input.title, &input.parent_folder_id)
}
pub fn bookmark_folder_rename(input: BookmarkFolderRenameInput) -> Result<Snapshot> {
    lock_state()?.rename_bookmark_folder(&input.folder_id, &input.title)
}
pub fn bookmark_folder_set_parent(input: BookmarkFolderSetParentInput) -> Result<Snapshot> {
    lock_state()?.set_bookmark_folder_parent(&input.folder_id, &input.parent_folder_id)
}
pub fn bookmark_folder_remove(input: BookmarkFolderIdInput) -> Result<Snapshot> {
    lock_state()?.remove_bookmark_folder(&input.folder_id)
}
pub fn bookmark_set_folder(input: BookmarkSetFolderInput) -> Result<Snapshot> {
    lock_state()?.set_bookmark_folder(&input.bookmark_id, &input.folder_id)
}
pub fn bookmark_open(input: BookmarkOpenInput) -> Result<Snapshot> {
    if input.private {
        lock_state()?.open_bookmark_in_private(&input.bookmark_id)
    } else {
        lock_state()?.open_bookmark(&input.bookmark_id, &input.reuse_tab_id)
    }
}
pub fn split_group_save(input: SplitGroupSaveInput) -> Result<Snapshot> {
    lock_state()?.save_live_split(input)
}
pub fn split_group_remove(input: SplitGroupIdInput) -> Result<Snapshot> {
    lock_state()?.remove_split_group(&input.split_group_id)
}

pub const COMMAND_NAMES: &[&str] = &[
    "browserSnapshot",
    "workArchiveExport",
    "workArchivePreview",
    "workArchivePrepare",
    "workArchiveImport",
    "workspaceCreate",
    "tabCreate",
    "tabOpenExternal",
    "tabActivate",
    "tabClose",
    "tabNavigated",
    "tabSetFavorite",
    "tabSetPinned",
    "tabMove",
    "tabSetWorkspace",
    "workspaceActivate",
    "workspaceRename",
    "workspaceRemove",
    "workspaceMove",
    "snapshotRestore",
    "keymapSet",
    "keymapDefaults",
    "bookmarkCreate",
    "bookmarkUpdate",
    "bookmarkRemove",
    "bookmarkMove",
    "bookmarkFolderCreate",
    "bookmarkFolderRename",
    "bookmarkFolderSetParent",
    "bookmarkFolderRemove",
    "bookmarkSetFolder",
    "tabReset",
    "bookmarkOpen",
    "splitGroupSave",
    "splitGroupRemove",
    "tabRename",
    "syncPutBookmark",
    "syncPutFolder",
    "syncRemoveBookmark",
    "syncRemoveFolder",
    "syncMoveBookmark",
    "tabsHidden",
];

fn run_json<I, O>(payload_json: &str, handler: fn(I) -> Result<O>) -> Result<String>
where
    I: DeserializeOwned,
    O: Serialize,
{
    let input: I = serde_json::from_str(payload_json).map_err(|err| {
        CoreError::custom(
            "browser.invalid_input",
            format!("invalid command payload: {err}"),
        )
    })?;
    let output = handler(input)?;
    serde_json::to_string(&output).map_err(|err| {
        CoreError::custom(
            "browser.serialization_error",
            format!("failed to serialize command output: {err}"),
        )
    })
}

#[derive(Debug, Clone, Copy, Default)]
pub struct BrowserPackage;

impl BrowserPackage {
    pub fn invoke_str(&self, command: &str, payload_json: &str) -> Result<String> {
        let payload = if payload_json.trim().is_empty() {
            "{}"
        } else {
            payload_json
        };
        match command {
            "browserSnapshot" => run_json(payload, browser_snapshot),
            "workArchiveExport" => run_json(payload, work_archive_export),
            "workArchivePreview" => run_json(payload, work_archive_preview),
            "workArchivePrepare" => run_json(payload, work_archive_prepare),
            "workArchiveImport" => run_json(payload, work_archive_import),
            "workspaceCreate" => run_json(payload, workspace_create),
            "tabCreate" => run_json(payload, tab_create),
            "tabOpenExternal" => run_json(payload, tab_open_external),
            "tabActivate" => run_json(payload, tab_activate),
            "tabClose" => run_json(payload, tab_close),
            "tabNavigated" => run_json(payload, tab_navigated),
            "tabSetFavorite" => run_json(payload, tab_set_favorite),
            "tabSetPinned" => run_json(payload, tab_set_pinned),
            "tabMove" => run_json(payload, tab_move),
            "tabSetWorkspace" => run_json(payload, tab_set_workspace),
            "workspaceActivate" => run_json(payload, workspace_activate),
            "workspaceRename" => run_json(payload, workspace_rename),
            "workspaceRemove" => run_json(payload, workspace_remove),
            "workspaceMove" => run_json(payload, workspace_move),
            "snapshotRestore" => run_json(payload, snapshot_restore),
            "keymapSet" => run_json(payload, keymap_set),
            "keymapDefaults" => run_json(payload, keymap_defaults),
            "bookmarkCreate" => run_json(payload, bookmark_create),
            "bookmarkUpdate" => run_json(payload, bookmark_update),
            "bookmarkRemove" => run_json(payload, bookmark_remove),
            "bookmarkMove" => run_json(payload, bookmark_move),
            "bookmarkFolderCreate" => run_json(payload, bookmark_folder_create),
            "bookmarkFolderRename" => run_json(payload, bookmark_folder_rename),
            "bookmarkFolderSetParent" => run_json(payload, bookmark_folder_set_parent),
            "bookmarkFolderRemove" => run_json(payload, bookmark_folder_remove),
            "bookmarkSetFolder" => run_json(payload, bookmark_set_folder),
            "tabReset" => run_json(payload, tab_reset),
            "bookmarkOpen" => run_json(payload, bookmark_open),
            "splitGroupSave" => run_json(payload, split_group_save),
            "splitGroupRemove" => run_json(payload, split_group_remove),
            "tabRename" => run_json(payload, tab_rename),
            "syncPutBookmark" => run_json(payload, sync_put_bookmark),
            "syncPutFolder" => run_json(payload, sync_put_folder),
            "syncRemoveBookmark" => run_json(payload, sync_remove_bookmark),
            "syncRemoveFolder" => run_json(payload, sync_remove_folder),
            "syncMoveBookmark" => run_json(payload, sync_move_bookmark),
            "tabsHidden" => run_json(payload, tabs_hidden),
            _ => Err(CoreError::custom(
                "browser.unknown_command",
                format!("unknown browser command: {command}"),
            )),
        }
    }

    pub fn invoke_json(
        &self,
        command: &str,
        payload: serde_json::Value,
    ) -> Result<serde_json::Value> {
        let payload_json = serde_json::to_string(&payload).map_err(|err| {
            CoreError::custom(
                "browser.invalid_input",
                format!("failed to encode json payload: {err}"),
            )
        })?;
        let raw = self.invoke_str(command, &payload_json)?;
        serde_json::from_str(&raw).map_err(|err| {
            CoreError::custom(
                "browser.serialization_error",
                format!("failed to decode json output: {err}"),
            )
        })
    }
}

pub fn browser_package() -> BrowserPackage {
    BrowserPackage
}
