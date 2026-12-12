use yeoyu_core::domain::BrowserState;

#[test]
fn receive_changes_the_bound_tree_without_changing_the_selected_space_or_tab() {
    let mut state = BrowserState::default();
    let owner = "workspace-1";
    state.create_bookmark_folder("Synced", "").unwrap();
    state.create_workspace("Visible").unwrap();
    let before = state.create_bookmark_folder("Visible", "").unwrap();
    let visible = &before.active_workspace_id;
    let child = state
        .sync_put_folder(owner, "", "Child", "folder-1")
        .unwrap()
        .bookmark_folders
        .pop()
        .unwrap()
        .id;
    let nested = state
        .sync_put_folder(owner, "", "Nested", &child)
        .unwrap()
        .bookmark_folders
        .pop()
        .unwrap()
        .id;
    let page = state
        .sync_put_bookmark(owner, "", "Page", "https://example.com", &nested)
        .unwrap()
        .bookmarks
        .pop()
        .unwrap()
        .id;
    state.sync_move_bookmark(owner, &page, 0).unwrap();
    state
        .sync_put_folder(owner, &nested, "Moved", "folder-1")
        .unwrap();
    state
        .sync_put_bookmark(
            owner,
            &page,
            "Updated",
            "https://example.com/updated",
            &child,
        )
        .unwrap();
    let changed = state.snapshot();
    assert_eq!(changed.bookmarks[0].folder_id, child);
    assert_eq!(changed.bookmarks[0].title, "Updated");
    assert_eq!(changed.bookmarks[0].workspace_id, owner);
    assert!(
        state
            .sync_put_bookmark(
                owner,
                &page,
                "Lost",
                "https://example.com/wrong",
                "folder-2"
            )
            .is_err()
    );
    assert!(
        state
            .sync_put_folder(owner, &nested, "Lost", "folder-2")
            .is_err()
    );
    assert!(
        state
            .sync_put_folder(owner, "folder-1", "Cycle", &nested)
            .is_err()
    );
    assert!(
        state
            .sync_put_folder("missing-space", "", "Lost", "")
            .is_err()
    );
    assert!(state.sync_remove_folder(visible, &child).is_err());
    assert!(state.sync_remove_bookmark(visible, &page).is_err());
    assert!(state.sync_move_bookmark(visible, &page, 1).is_err());
    assert!(state.create_bookmark_folder("User", &child).is_err());
    assert!(state.set_bookmark_folder(&page, "folder-2").is_err());
    assert_eq!(state.snapshot(), changed);
    let promoted = state.sync_remove_folder(owner, &child).unwrap();
    assert_eq!(promoted.bookmarks[0].folder_id, "folder-1");
    let after = state.sync_remove_bookmark(owner, &page).unwrap();
    assert_eq!(after.active_workspace_id, before.active_workspace_id);
    assert_eq!(after.active_tab_id, before.active_tab_id);
    assert_eq!(after.tabs, before.tabs);
    assert_eq!(after.workspaces, before.workspaces);
    assert_eq!(after.bookmarks, before.bookmarks);
}
