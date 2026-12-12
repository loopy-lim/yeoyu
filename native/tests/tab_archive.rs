use serde_json::{from_value, json, to_string};
use yeoyu_core::{
    SnapshotRestoreInput,
    domain::{BrowserState, Snapshot},
    snapshot_restore, tab_activate, tab_close, workspace_activate, workspace_remove,
};

fn restore(snapshot: &Snapshot) -> Snapshot {
    snapshot_restore(SnapshotRestoreInput {
        json: to_string(snapshot).unwrap(),
    })
    .unwrap()
}

#[test]
fn departing_panes_restart_inactivity_without_changing_focus_or_saved_state() {
    let mut state = BrowserState::default();
    for url in [
        "https://side.test",
        "https://tail.test",
        "https://old.test",
        "https://main.test",
    ] {
        state.create_tab("workspace-1", url).unwrap();
    }
    let mut seed = state.snapshot();
    for tab in &mut seed.tabs {
        tab.updated_at = 1;
        tab.custom_title = tab.id.clone();
    }
    state.restore(&to_string(&seed).unwrap()).unwrap();
    let private = state
        .create_private_tab("workspace-1", "https://private.test")
        .unwrap()
        .active_tab_id
        .unwrap();
    let before = state.activate_tab("tab-4").unwrap();
    let updated = state
        .tabs_hidden(&[
            "tab-1".into(),
            "tab-2".into(),
            "tab-4".into(),
            "gone".into(),
            private,
        ])
        .unwrap();
    assert_eq!(updated.active_tab_id, before.active_tab_id);
    assert_eq!(updated.workspaces, before.workspaces);
    assert_eq!(updated.tabs[2..], before.tabs[2..]);
    for tab in &updated.tabs[..2] {
        assert!(tab.updated_at > 1);
        assert_eq!(tab.id, tab.custom_title);
    }
    let restarted = BrowserState::default()
        .restore(&to_string(&updated).unwrap())
        .unwrap();
    assert_eq!(restarted.tabs, updated.tabs[..4]);
}

#[test]
fn automatic_destinations_skip_archived_tabs_without_mutating_them() {
    let mut state = BrowserState::default();
    let space = state.snapshot().active_workspace_id;
    for url in ["https://b.test", "https://a.test", "https://c.test"] {
        state.create_tab(&space, url).unwrap();
    }
    let mut original = state.activate_tab("tab-1").unwrap();
    original.tabs[1].updated_at = 1;
    original.tabs[1].custom_title = "Notes".into();
    let archived = original.tabs[1].clone();
    let restored = restore(&original);
    let close = |tab: &str| {
        tab_close(
            from_value(
                json!({"tabId": tab, "returnToTabId": "tab-2", "excludedTabIds": ["tab-2"]}),
            )
            .unwrap(),
        )
        .unwrap()
    };
    let first = close("tab-1");
    assert_eq!(first.active_tab_id.as_deref(), Some("tab-3"));
    assert_eq!(first.revision, restored.revision + 1);
    let last = close("tab-3");
    assert_eq!(last.tabs[0], archived);
    assert_eq!(last.tabs[1].url, "about:blank");
    assert_eq!(last.active_tab_id.as_ref(), Some(&last.tabs[1].id));
    assert_eq!(last.workspaces[0].last_active_tab_id, last.active_tab_id);

    let mut other = state.create_workspace("Other").unwrap();
    other.workspaces[0].last_active_tab_id = Some(archived.id.clone());
    other.tabs[1] = archived.clone();
    restore(&other);
    let back = workspace_activate(
        from_value(json!({"workspaceId": space, "excludedTabIds": ["tab-1", "tab-2"]})).unwrap(),
    )
    .unwrap();
    assert_eq!(back.active_tab_id.as_deref(), Some("tab-3"));
    restore(&other);
    let removed = workspace_remove(
        from_value(
            json!({"workspaceId": other.active_workspace_id, "excludedTabIds": ["tab-1", "tab-2"]}),
        )
        .unwrap(),
    )
    .unwrap();
    assert_eq!(removed.active_tab_id.as_deref(), Some("tab-3"));
    restore(&other);
    let empty = workspace_activate(
        from_value(json!({"workspaceId": space, "excludedTabIds": ["tab-1", "tab-2", "tab-3"]}))
            .unwrap(),
    )
    .unwrap();
    assert_eq!(empty.tabs.last().unwrap().url, "about:blank");
    assert_eq!(
        empty.active_tab_id.as_ref(),
        Some(&empty.tabs.last().unwrap().id)
    );
    assert_eq!(restore(&empty).tabs[1], archived);
    let explicit = tab_activate(from_value(json!({"tabId": "tab-2"})).unwrap()).unwrap();
    assert_eq!(explicit.active_tab_id.as_deref(), Some("tab-2"));
    assert!(explicit.tabs[1].updated_at > archived.updated_at);
    assert_eq!(explicit.tabs[1].custom_title, archived.custom_title);
    assert_eq!(explicit.tabs[1].url, archived.url);
}
