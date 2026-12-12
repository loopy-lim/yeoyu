use yeoyu_core::{
    browser_package,
    domain::{BrowserState, KeyBinding},
};

#[test]
fn saved_tab_close_preserves_destination_and_resumes_the_same_identity() {
    for favorite in [false, true] {
        let mut state = BrowserState::default();
        let id = state
            .create_tab("workspace-1", "https://example.com/home")
            .unwrap()
            .active_tab_id
            .unwrap();
        state
            .navigate_tab(&id, "https://example.com/home", "Home")
            .unwrap();
        if favorite {
            state.set_tab_favorite(&id, true).unwrap();
        } else {
            state.set_tab_pinned(&id, true).unwrap();
        }
        state
            .navigate_tab(&id, "https://example.com/away", "Away")
            .unwrap();
        let closed = serde_json::to_value(state.close_tab(&id).unwrap()).unwrap();
        let saved = closed["tabs"]
            .as_array()
            .unwrap()
            .iter()
            .find(|tab| tab["id"] == id);
        assert!(
            saved.is_some(),
            "closing a saved tab must retain its identity"
        );
        let saved = saved.unwrap();
        assert_eq!(saved["url"], "https://example.com/home");
        assert_eq!(saved["title"], "Home");
        assert_eq!(saved["suspended"], true);
        assert_eq!(saved["homeUrl"], "https://example.com/home");
        state.restore(&closed.to_string()).unwrap();
        let before = state.snapshot();
        assert!(
            state
                .navigate_tab(&id, "https://late.example", "Late")
                .is_err()
        );
        assert_eq!(state.snapshot(), before);
        let resumed = serde_json::to_value(state.activate_tab(&id).unwrap()).unwrap();
        assert_eq!(resumed["activeTabId"], id);
        assert_eq!(
            resumed["tabs"]
                .as_array()
                .unwrap()
                .iter()
                .find(|tab| tab["id"] == id)
                .unwrap()["suspended"],
            false
        );
    }
}

#[test]
fn global_favorite_activation_keeps_the_selected_space_and_remembers_it() {
    let mut state = BrowserState::default();
    let id = state
        .create_tab("workspace-1", "https://example.com")
        .unwrap()
        .active_tab_id
        .unwrap();
    state.set_tab_favorite(&id, true).unwrap();
    state.create_workspace("Other").unwrap();
    let selected = state.activate_tab(&id).unwrap();
    assert_eq!(selected.active_workspace_id, "workspace-2");
    assert_eq!(
        selected.workspaces[1].last_active_tab_id.as_deref(),
        Some(id.as_str())
    );
    state.activate_workspace("workspace-1").unwrap();
    let restored = state.activate_workspace("workspace-2").unwrap();
    assert_eq!(restored.active_tab_id.as_deref(), Some(id.as_str()));
    let closed = state.close_tab(&id).unwrap();
    assert_eq!(closed.active_workspace_id, "workspace-2");
    assert_ne!(closed.active_tab_id.as_deref(), Some(id.as_str()));
    state
        .restore(&serde_json::to_string(&closed).unwrap())
        .unwrap();
}

#[test]
fn pinning_a_global_favorite_moves_it_to_the_current_space_without_losing_home() {
    let mut state = BrowserState::default();
    let id = state
        .create_tab("workspace-1", "https://example.com/home")
        .unwrap()
        .active_tab_id
        .unwrap();
    state.set_tab_favorite(&id, true).unwrap();
    state
        .navigate_tab(&id, "https://example.com/away", "Away")
        .unwrap();
    state.create_workspace("Other").unwrap();
    state.activate_tab(&id).unwrap();
    let pinned = serde_json::to_value(state.set_tab_pinned(&id, true).unwrap()).unwrap();
    let tab = pinned["tabs"]
        .as_array()
        .unwrap()
        .iter()
        .find(|tab| tab["id"] == id)
        .unwrap();
    assert_eq!(tab["favorite"], false);
    assert_eq!(tab["pinned"], true);
    assert_eq!(tab["workspaceId"], "workspace-2");
    assert_eq!(tab["homeUrl"], "https://example.com/home");
}

#[test]
fn legacy_saved_tabs_gain_home_metadata_and_only_legacy_pin_shortcuts_migrate() {
    let mut state = BrowserState::default();
    let mut legacy = serde_json::to_value(
        state
            .create_tab("workspace-1", "https://example.com")
            .unwrap(),
    )
    .unwrap();
    legacy.as_object_mut().unwrap().remove("keymapVersion");
    legacy["tabs"][0]["favorite"] = serde_json::json!(true);
    legacy["tabs"][0]["pinned"] = serde_json::json!(true);
    legacy["keyBindings"] = serde_json::json!([
        {"key":"d","meta":true,"ctrl":false,"alt":false,"shift":false,"command":"favorites.toggle"},
        {"key":"d","meta":false,"ctrl":true,"alt":false,"shift":false,"command":"custom.keep"},
        {"key":"d","meta":true,"ctrl":false,"alt":false,"shift":true,"command":"favorites.toggle"}
    ]);
    let restored = serde_json::to_value(state.restore(&legacy.to_string()).unwrap()).unwrap();
    assert_eq!(restored["tabs"][0]["homeUrl"], "https://example.com");
    assert_eq!(restored["tabs"][0]["favorite"], true);
    assert_eq!(restored["tabs"][0]["pinned"], false);
    assert_eq!(restored["keyBindings"][0]["command"], "pins.toggle");
    assert_eq!(restored["keyBindings"][1]["command"], "custom.keep");
    assert_eq!(restored["keyBindings"][2]["command"], "favorites.toggle");
    let defaults = BrowserState::default().snapshot();
    assert!(
        defaults
            .key_bindings
            .iter()
            .filter(|b| b.key == "d" && !b.shift)
            .all(|b| b.command == "pins.toggle")
    );
}

#[test]
fn an_explicit_custom_favorite_shortcut_survives_future_restores() {
    let mut state = BrowserState::default();
    state
        .set_keymap(vec![KeyBinding::command(
            "d",
            true,
            false,
            false,
            false,
            "favorites.toggle",
        )])
        .unwrap();
    let saved = serde_json::to_string(&state.snapshot()).unwrap();
    let restored = state.restore(&saved).unwrap();
    assert_eq!(restored.key_bindings[0].command, "favorites.toggle");
}

#[test]
fn removing_a_closed_pin_returns_an_ordinary_open_tab() {
    let mut state = BrowserState::default();
    let id = state
        .create_tab("workspace-1", "https://example.com")
        .unwrap()
        .active_tab_id
        .unwrap();
    state.set_tab_pinned(&id, true).unwrap();
    state.close_tab(&id).unwrap();
    let unpinned = state.set_tab_pinned(&id, false).unwrap();
    let tab = unpinned.tabs.iter().find(|tab| tab.id == id).unwrap();
    assert!(!tab.suspended);
    assert!(!tab.pinned);
    assert!(tab.home_url.is_empty());
    assert_eq!(tab.url, "https://example.com");
    state
        .restore(&serde_json::to_string(&unpinned).unwrap())
        .unwrap();
}

#[test]
fn moving_a_global_favorite_converts_it_to_a_pin_and_clears_other_space_memories() {
    let mut state = BrowserState::default();
    let id = state
        .create_tab("workspace-1", "https://example.com")
        .unwrap()
        .active_tab_id
        .unwrap();
    state.set_tab_favorite(&id, true).unwrap();
    state.create_workspace("Other").unwrap();
    state.activate_tab(&id).unwrap();
    state.create_workspace("Third").unwrap();
    state.activate_tab(&id).unwrap();
    let moved = state.set_tab_workspace(&id, "workspace-2").unwrap();
    assert_eq!(moved.active_workspace_id, "workspace-2");
    let tab = moved.tabs.iter().find(|tab| tab.id == id).unwrap();
    assert!(tab.pinned);
    assert!(!tab.favorite);
    assert_eq!(tab.home_url, "https://example.com");
    assert!(
        moved
            .workspaces
            .iter()
            .filter(|space| space.id != "workspace-2")
            .all(|space| space.last_active_tab_id.as_deref() != Some(id.as_str()))
    );
    state
        .restore(&serde_json::to_string(&moved).unwrap())
        .unwrap();
}

#[test]
fn recreated_space_cannot_reuse_a_removed_spaces_login_container() {
    let mut state = BrowserState::default();
    let added = state.create_workspace("Temporary").unwrap();
    let original = added.workspaces.last().unwrap();
    let cleaned = state.remove_workspace(&original.id).unwrap();
    let mut restarted = BrowserState::default();
    restarted
        .restore(&serde_json::to_string(&cleaned).unwrap())
        .unwrap();
    let next = restarted.create_workspace("Temporary").unwrap();
    let replacement = next.workspaces.last().unwrap();
    assert_ne!(original.id, replacement.id);
    assert_ne!(original.context_key, replacement.context_key);
}

#[test]
fn closing_preview_returns_to_live_source_instead_of_adjacent_tab() {
    let mut state = BrowserState::default();
    let ws = state.snapshot().active_workspace_id.clone();
    let source = state
        .create_tab(&ws, "https://one.example")
        .unwrap()
        .active_tab_id
        .unwrap();
    state.create_tab(&ws, "https://unrelated.example").unwrap();
    let preview = state
        .create_tab(&ws, "https://preview.example")
        .unwrap()
        .active_tab_id
        .unwrap();
    let closed = state
        .close_tab_returning_to(&preview, Some(&source))
        .unwrap();
    assert_eq!(closed.active_tab_id, Some(source));
    assert!(!closed.tabs.iter().any(|tab| tab.id == preview));
}

#[test]
fn closing_active_tab_falls_forward_then_backward() {
    let mut state = BrowserState::default();
    let workspace = state.snapshot().active_workspace_id.clone();
    let a = state
        .create_tab(&workspace, "https://a.example")
        .unwrap()
        .active_tab_id
        .unwrap();
    let b = state
        .create_tab(&workspace, "https://b.example")
        .unwrap()
        .active_tab_id
        .unwrap();

    state.activate_tab(&a).unwrap();
    let snapshot = state.close_tab(&a).unwrap();
    assert_eq!(snapshot.active_tab_id.as_deref(), Some(b.as_str()));
    assert_eq!(snapshot.tabs.len(), 1);

    // Closing the active space's last tab seeds a fresh blank tab in the
    // SAME commit — the window is never tabless.
    let snapshot = state.close_tab(&b).unwrap();
    let seeded = snapshot.active_tab_id.as_deref().unwrap();
    let tab = snapshot.tabs.iter().find(|tab| tab.id == seeded).unwrap();
    assert_eq!(tab.url, "about:blank");
    assert_eq!(tab.workspace_id, workspace);
    assert_eq!(snapshot.tabs.len(), 1);
}

#[test]
fn inactivity_starts_when_leaving_a_long_running_active_page() {
    let mut state = BrowserState::default();
    let workspace = state.snapshot().active_workspace_id;
    state
        .create_tab(&workspace, "https://example.com/one")
        .unwrap();
    let mut old = state
        .create_tab(&workspace, "https://example.com/two")
        .unwrap();
    old.tabs[0].updated_at = 1;
    old.tabs[1].updated_at = 2;
    state
        .restore(&serde_json::to_string(&old).unwrap())
        .unwrap();
    let next = state
        .create_tab(&workspace, "https://example.com/new")
        .unwrap();
    assert_eq!(next.tabs[0].updated_at, 1);
    assert!(next.tabs[1].updated_at > 2);
    assert_eq!(next.tabs[1].id, old.tabs[1].id);
}

#[test]
fn switching_spaces_reopens_the_last_used_tab() {
    let mut state = BrowserState::default();
    let workspace = state.snapshot().active_workspace_id.clone();
    let a = state
        .create_tab(&workspace, "https://a.example")
        .unwrap()
        .active_tab_id
        .unwrap();
    let b = state
        .create_tab(&workspace, "https://b.example")
        .unwrap()
        .active_tab_id
        .unwrap();
    state.activate_tab(&a).unwrap();
    let side = state.create_workspace("Side").unwrap();
    let side_workspace = side.active_workspace_id.clone();
    state.activate_workspace(&workspace).unwrap();
    state.activate_tab(&b).unwrap();

    state.activate_workspace(&side_workspace).unwrap();
    let back = state.activate_workspace(&workspace).unwrap();
    // The space reopens where the user left off: b (last used), not a.
    assert_eq!(back.active_tab_id.as_deref(), Some(b.as_str()));
}

#[test]
fn moving_the_active_tab_carries_the_active_space() {
    let mut state = BrowserState::default();
    let workspace = state.snapshot().active_workspace_id.clone();
    let a = state
        .create_tab(&workspace, "https://a.example")
        .unwrap()
        .active_tab_id
        .unwrap();
    let side = state.create_workspace("Side").unwrap();
    let side_workspace = side.active_workspace_id.clone();
    state.activate_workspace(&workspace).unwrap();

    let moved = state.set_tab_workspace(&a, &side_workspace).unwrap();
    assert_eq!(moved.active_workspace_id, side_workspace);
    assert_eq!(moved.active_tab_id.as_deref(), Some(a.as_str()));
    let tab = moved.tabs.iter().find(|tab| tab.id == a).unwrap();
    assert_eq!(tab.workspace_id, side_workspace);
}

#[test]
fn moving_an_inactive_tab_leaves_active_pointers_untouched() {
    let mut state = BrowserState::default();
    let workspace = state.snapshot().active_workspace_id.clone();
    let a = state
        .create_tab(&workspace, "https://a.example")
        .unwrap()
        .active_tab_id
        .unwrap();
    let b = state
        .create_tab(&workspace, "https://b.example")
        .unwrap()
        .active_tab_id
        .unwrap();
    let side = state.create_workspace("Side").unwrap();
    let side_workspace = side.active_workspace_id.clone();
    state.activate_workspace(&workspace).unwrap();

    let moved = state.set_tab_workspace(&a, &side_workspace).unwrap();
    assert_eq!(moved.active_workspace_id, workspace);
    assert_eq!(moved.active_tab_id.as_deref(), Some(b.as_str()));
}

#[test]
fn create_workspace_at_the_revision_boundary_is_atomic() {
    let mut state = BrowserState::default();
    let max_minus = u32::MAX - 1;
    let imported = format!(
        r#"{{"version":1,"revision":{max_minus},"workspaces":[{{"id":"workspace-1","name":"Default"}}],"tabs":[],"activeWorkspaceId":"workspace-1","activeTabId":null,"keyBindings":[]}}"#
    );
    state.restore(&imported).unwrap();
    let before = state.snapshot();

    // The workspace must not outlive its seed tab when the revision
    // overflows mid-create.
    assert!(state.create_workspace("Edge").is_err());
    assert_eq!(state.snapshot(), before);
}

#[test]
fn restore_rejects_a_dangling_space_last_active_pointer() {
    let mut state = BrowserState::default();
    let before = state.snapshot();
    let invalid = r#"{"version":1,"revision":9,"workspaces":[{"id":"workspace-1","name":"Default","lastActiveTabId":"tab-9"}],"tabs":[],"activeWorkspaceId":"workspace-1","activeTabId":null,"keyBindings":[]}"#;

    assert!(state.restore(invalid).is_err());
    assert_eq!(state.snapshot(), before);
}

#[test]
fn snapshots_from_before_space_last_active_restore_without_the_field() {
    let mut state = BrowserState::default();
    let imported = r#"{"version":1,"revision":5,"workspaces":[{"id":"workspace-1","name":"Default"}],"tabs":[{"id":"tab-1","workspaceId":"workspace-1","url":"https://example.com","title":""}],"activeWorkspaceId":"workspace-1","activeTabId":"tab-1","keyBindings":[]}"#;

    let restored = state.restore(imported).unwrap();
    assert_eq!(restored.workspaces[0].last_active_tab_id, None);
    assert_eq!(restored.active_tab_id.as_deref(), Some("tab-1"));
}

#[test]
fn entering_an_empty_space_opens_a_fresh_new_tab() {
    let mut state = BrowserState::default();
    let workspace = state.snapshot().active_workspace_id.clone();
    let a = state
        .create_tab(&workspace, "https://a.example")
        .unwrap()
        .active_tab_id
        .unwrap();

    // Creating a space activates it seeded with a new tab, never empty.
    let created = state.create_workspace("Side").unwrap();
    assert_eq!(created.active_workspace_id, "workspace-2");
    let seeded = created.active_tab_id.as_deref().unwrap();
    let tab = created.tabs.iter().find(|tab| tab.id == seeded).unwrap();
    assert_eq!(tab.workspace_id, "workspace-2");
    assert_eq!(tab.url, "about:blank");

    let back = state.activate_workspace(&workspace).unwrap();
    assert_eq!(back.active_tab_id.as_deref(), Some(a.as_str()));

    // A space whose tabs are all closed seeds again on re-entry.
    let seeded_id = seeded.to_string();
    state.close_tab(&seeded_id).unwrap();
    let reentered = state.activate_workspace("workspace-2").unwrap();
    let active = reentered.active_tab_id.unwrap();
    let tab = reentered.tabs.iter().find(|tab| tab.id == active).unwrap();
    assert_eq!(tab.workspace_id, "workspace-2");
    assert_eq!(tab.url, "about:blank");
}

#[test]
fn create_tab_rejects_unknown_workspace_without_mutating_state() {
    let mut state = BrowserState::default();
    let before = state.snapshot();
    assert!(
        state
            .create_tab("workspace-404", "https://example.com")
            .is_err()
    );
    assert_eq!(state.snapshot(), before);
}

#[test]
fn navigation_event_after_close_is_rejected_without_mutation() {
    let mut state = BrowserState::default();
    let workspace = state.snapshot().active_workspace_id.clone();
    let tab = state
        .create_tab(&workspace, "https://before.example")
        .unwrap()
        .active_tab_id
        .unwrap();
    state.close_tab(&tab).unwrap();
    let before = state.snapshot();

    assert!(
        state
            .navigate_tab(&tab, "https://late.example", "Late")
            .is_err()
    );
    assert_eq!(state.snapshot(), before);
}

#[test]
fn restore_rejects_dangling_tab_and_preserves_current_state() {
    let mut state = BrowserState::default();
    let before = state.snapshot();
    let invalid = r#"{"version":1,"revision":9,"workspaces":[{"id":"workspace-1","name":"Default"}],"tabs":[{"id":"tab-1","workspaceId":"missing","url":"https://example.com","title":""}],"activeWorkspaceId":"workspace-1","activeTabId":"tab-1","keyBindings":[]}"#;

    assert!(state.restore(invalid).is_err());
    assert_eq!(state.snapshot(), before);
}

#[test]
fn restore_round_trips_and_future_ids_do_not_collide() {
    let mut state = BrowserState::default();
    let workspace = state.snapshot().active_workspace_id.clone();
    state.create_tab(&workspace, "https://one.example").unwrap();
    let saved = serde_json::to_string(&state.snapshot()).unwrap();

    let restored = state.restore(&saved).unwrap();
    assert_eq!(restored.revision, 2);
    let next = state.create_tab(&workspace, "https://two.example").unwrap();
    assert_eq!(next.active_tab_id.as_deref(), Some("tab-2"));
}

#[test]
fn restore_increments_current_revision_instead_of_trusting_imported_revision() {
    let mut state = BrowserState::default();
    let workspace = state.snapshot().active_workspace_id.clone();
    state
        .create_tab(&workspace, "https://current.example")
        .unwrap();
    state
        .navigate_tab("tab-1", "https://current.example/updated", "Current")
        .unwrap();
    let imported = r#"{"version":1,"revision":0,"workspaces":[{"id":"workspace-1","name":"Default"}],"tabs":[],"activeWorkspaceId":"workspace-1","activeTabId":null,"keyBindings":[]}"#;

    let restored = state.restore(imported).unwrap();
    assert_eq!(restored.revision, 3);
}

#[test]
fn restore_preserves_a_newer_imported_revision_before_incrementing() {
    let mut state = BrowserState::default();
    let imported = r#"{"version":1,"revision":41,"workspaces":[{"id":"workspace-1","name":"Default"}],"tabs":[],"activeWorkspaceId":"workspace-1","activeTabId":null,"keyBindings":[]}"#;

    let restored = state.restore(imported).unwrap();
    assert_eq!(restored.revision, 42);
}

#[test]
fn restore_rejects_numeric_ids_that_cannot_have_a_successor() {
    let mut state = BrowserState::default();
    let max = u64::MAX;
    let imported = format!(
        r#"{{"version":1,"revision":0,"workspaces":[{{"id":"workspace-{max}","name":"Default"}}],"tabs":[{{"id":"tab-{max}","workspaceId":"workspace-{max}","url":"https://example.com","title":""}}],"activeWorkspaceId":"workspace-{max}","activeTabId":"tab-{max}","keyBindings":[]}}"#
    );
    let before = state.snapshot();

    assert!(state.restore(&imported).is_err());
    assert_eq!(state.snapshot(), before);
}

#[test]
fn keymap_rejects_duplicate_chords_atomically() {
    let mut state = BrowserState::default();
    let duplicate = vec![
        KeyBinding::command("t", true, false, false, false, "tab.new"),
        KeyBinding::command("T", true, false, false, false, "other.command"),
    ];
    let before = state.snapshot();

    assert!(state.set_keymap(duplicate).is_err());
    assert_eq!(state.snapshot(), before);
}

fn observed_legacy_default_keymap() -> Vec<KeyBinding> {
    serde_json::from_str(include_str!("fixtures/legacy-keymap.json")).unwrap()
}

#[test]
fn legacy_default_keymap_restores_current_shortcuts_from_the_observed_profile() {
    for version in [None, Some(1)] {
        let mut state = BrowserState::default();
        let snapshot = state
            .create_tab("workspace-1", "https://example.com/keep")
            .unwrap();
        let mut saved = serde_json::to_value(&snapshot).unwrap();
        saved["keyBindings"] = serde_json::to_value(observed_legacy_default_keymap()).unwrap();
        if let Some(version) = version {
            saved["keymapVersion"] = serde_json::json!(version);
        } else {
            saved.as_object_mut().unwrap().remove("keymapVersion");
        }
        let restored = state.restore(&saved.to_string()).unwrap();
        assert_eq!(
            restored.key_bindings,
            BrowserState::default().snapshot().key_bindings
        );
        assert!(
            restored
                .key_bindings
                .iter()
                .any(|binding| binding.key == "s"
                    && binding.ctrl
                    && !binding.meta
                    && binding.command == "sidebar.toggle")
        );
        assert_eq!(restored.tabs, snapshot.tabs);
        assert_eq!(restored.active_tab_id, snapshot.active_tab_id);
    }
}

#[test]
fn legacy_default_keymap_migration_preserves_custom_removed_added_and_empty_profiles() {
    let original = observed_legacy_default_keymap();
    let mut command = original.clone();
    command[0].command = "custom.keep".into();
    let mut changed_key = original.clone();
    changed_key[0].key = "T".into();
    let mut modifier = original.clone();
    modifier[0].alt = true;
    let mut removed = original.clone();
    removed.remove(0);
    let mut added = original.clone();
    added.push(KeyBinding::command(
        "F12",
        false,
        true,
        false,
        false,
        "custom.keep",
    ));
    let mut reordered = original.clone();
    reordered.reverse();
    for bindings in [
        command,
        changed_key,
        modifier,
        removed,
        added,
        reordered,
        original[..15].to_vec(),
        vec![],
    ] {
        let mut state = BrowserState::default();
        state.set_keymap(bindings.clone()).unwrap();
        let saved = serde_json::to_string(&state.snapshot()).unwrap();
        assert_eq!(state.restore(&saved).unwrap().key_bindings, bindings);
    }
}

#[test]
fn legacy_default_keymap_migration_is_idempotent_and_later_customization_stays_custom() {
    let mut state = BrowserState::default();
    let mut saved = serde_json::to_value(state.snapshot()).unwrap();
    saved["keyBindings"] = serde_json::to_value(observed_legacy_default_keymap()).unwrap();
    let migrated = state.restore(&saved.to_string()).unwrap();
    let again = state
        .restore(&serde_json::to_string(&migrated).unwrap())
        .unwrap();
    assert_eq!(again.key_bindings, migrated.key_bindings);
    let mut customized = again.key_bindings;
    customized.retain(|binding| !(binding.key == "s" && binding.ctrl));
    state.set_keymap(customized.clone()).unwrap();
    let saved = serde_json::to_string(&state.snapshot()).unwrap();
    assert_eq!(state.restore(&saved).unwrap().key_bindings, customized);
}

#[test]
fn zen_shortcuts_only_upgrade_an_unmodified_v3_profile() {
    let mut state = BrowserState::default();
    let mut saved = state.snapshot().clone();
    saved.keymap_version = 3;
    saved
        .key_bindings
        .retain(|b| !(b.ctrl && b.alt && matches!(b.key.as_str(), "h" | "v" | "u" | "g" | "w")));
    let next = state
        .restore(&serde_json::to_string(&saved).unwrap())
        .unwrap();
    assert_eq!(
        next.key_bindings,
        BrowserState::default().snapshot().key_bindings
    );
    saved.key_bindings.pop();
    let next = state
        .restore(&serde_json::to_string(&saved).unwrap())
        .unwrap();
    assert_eq!(next.key_bindings, saved.key_bindings);
}

#[test]
fn toolbar_shortcut_migrates_only_an_unchanged_v4_keymap() {
    let mut state = BrowserState::default();
    let mut saved = state.snapshot().clone();
    saved.keymap_version = 4;
    saved
        .key_bindings
        .retain(|binding| binding.command != "toolbar.toggle");
    let restore = |state: &mut BrowserState, saved: &_| {
        state
            .restore(&serde_json::to_string(saved).unwrap())
            .unwrap()
    };
    let restored = restore(&mut state, &saved);
    assert!(
        restored
            .key_bindings
            .iter()
            .any(|b| b.command == "toolbar.toggle"
                && b.key == "w"
                && b.ctrl
                && b.alt
                && !b.meta
                && !b.shift)
    );
    saved.key_bindings.remove(0);
    assert_eq!(restore(&mut state, &saved).key_bindings, saved.key_bindings);
}

#[test]
fn defaults_cover_browser_commands_and_tab_slots() {
    let snapshot = BrowserState::default().snapshot();
    // Arc host set: prior 61 + N-family (+4) + clear/zoom (+10) + ⌥⌘ tab/space
    // (+6) + markdown copy (+2).
    assert_eq!(snapshot.key_bindings.len(), 88);
    assert_eq!(snapshot.keymap_version, 5);
    for command in [
        "tab.new",
        "window.new",
        "private.newTab",
        "tabs.clearUnpinned",
        "browser.zoomIn",
        "browser.zoomOut",
        "browser.zoomReset",
        "browser.copyUrlMarkdown",
        "space.next",
        "space.prev",
        "tab.close",
        "location.focus",
        "commandPalette.open",
        "browser.back",
        "browser.forward",
    ] {
        assert!(
            snapshot
                .key_bindings
                .iter()
                .any(|binding| binding.command == command)
        );
    }
    for slot in 1..=9 {
        assert!(
            snapshot
                .key_bindings
                .iter()
                .any(|binding| binding.command == format!("tab.activate.{slot}"))
        );
    }
}

#[test]
fn defaults_follow_arc_host_n_family() {
    let snapshot = BrowserState::default().snapshot();
    let command = |meta: bool, ctrl: bool, alt: bool, shift: bool| {
        snapshot
            .key_bindings
            .iter()
            .find(|binding| {
                binding.key.eq_ignore_ascii_case("n")
                    && binding.meta == meta
                    && binding.ctrl == ctrl
                    && binding.alt == alt
                    && binding.shift == shift
            })
            .map(|binding| binding.command.as_str())
    };
    assert_eq!(command(true, false, false, false), Some("window.new"));
    assert_eq!(command(false, true, false, false), Some("window.new"));
    assert_eq!(command(true, false, false, true), Some("private.newTab"));
    assert_eq!(command(false, true, false, true), Some("private.newTab"));
    assert_eq!(command(true, false, true, false), Some("window.new"));
    assert_eq!(command(false, true, true, false), Some("window.new"));
    assert_eq!(command(false, false, true, true), Some("private.newTab"));
}

#[test]
fn keymap_v2_migrates_shift_n_window_chords_to_private_and_adds_plain_n() {
    let mut state = BrowserState::default();
    let mut saved = serde_json::to_value(state.snapshot()).unwrap();
    saved["keymapVersion"] = serde_json::json!(1);
    saved["keyBindings"] = serde_json::json!([
        {"key":"n","meta":true,"ctrl":false,"alt":false,"shift":true,"command":"window.new"},
        {"key":"n","meta":false,"ctrl":true,"alt":false,"shift":true,"command":"window.new"},
        {"key":"n","meta":false,"ctrl":false,"alt":true,"shift":true,"command":"window.new"},
        {"key":"t","meta":true,"ctrl":false,"alt":false,"shift":false,"command":"tab.new"}
    ]);
    let restored = state.restore(&saved.to_string()).unwrap();
    assert_eq!(restored.keymap_version, 5);
    let n = |meta: bool, ctrl: bool, alt: bool, shift: bool| {
        restored
            .key_bindings
            .iter()
            .find(|binding| {
                binding.key.eq_ignore_ascii_case("n")
                    && binding.meta == meta
                    && binding.ctrl == ctrl
                    && binding.alt == alt
                    && binding.shift == shift
            })
            .map(|binding| binding.command.as_str())
    };
    assert_eq!(n(true, false, false, true), Some("private.newTab"));
    assert_eq!(n(false, true, false, true), Some("private.newTab"));
    assert_eq!(n(false, false, true, true), Some("private.newTab"));
    assert_eq!(n(true, false, false, false), Some("window.new"));
    assert_eq!(n(false, true, false, false), Some("window.new"));
    assert_eq!(n(true, false, true, false), Some("window.new"));
    assert_eq!(n(false, true, true, false), Some("window.new"));
}

#[test]
fn keymap_v2_leaves_custom_shift_n_commands_alone() {
    let mut state = BrowserState::default();
    let mut saved = serde_json::to_value(state.snapshot()).unwrap();
    saved["keymapVersion"] = serde_json::json!(1);
    saved["keyBindings"] = serde_json::json!([
        {"key":"n","meta":true,"ctrl":false,"alt":false,"shift":true,"command":"custom.keep"},
        {"key":"n","meta":true,"ctrl":false,"alt":false,"shift":false,"command":"sidebar.toggle"}
    ]);
    let restored = state.restore(&saved.to_string()).unwrap();
    assert_eq!(restored.keymap_version, 5);
    assert_eq!(
        restored
            .key_bindings
            .iter()
            .find(|binding| binding.meta && binding.shift && binding.key == "n")
            .map(|binding| binding.command.as_str()),
        Some("custom.keep")
    );
    assert_eq!(
        restored
            .key_bindings
            .iter()
            .find(|binding| binding.meta && !binding.shift && !binding.alt && binding.key == "n")
            .map(|binding| binding.command.as_str()),
        Some("sidebar.toggle")
    );
}

#[test]
fn keymap_v3_appends_clear_zoom_space_and_markdown_chords() {
    let mut state = BrowserState::default();
    let mut saved = serde_json::to_value(state.snapshot()).unwrap();
    saved["keymapVersion"] = serde_json::json!(2);
    saved["keyBindings"] = serde_json::json!([
        {"key":"t","meta":true,"ctrl":false,"alt":false,"shift":false,"command":"tab.new"}
    ]);
    let restored = state.restore(&saved.to_string()).unwrap();
    assert_eq!(restored.keymap_version, 5);
    for command in [
        "tabs.clearUnpinned",
        "browser.zoomIn",
        "browser.zoomOut",
        "browser.zoomReset",
        "browser.copyUrlMarkdown",
        "space.next",
        "space.prev",
    ] {
        assert!(
            restored
                .key_bindings
                .iter()
                .any(|binding| binding.command == command),
            "missing {command}"
        );
    }
}

#[test]
fn defaults_ship_ctrl_twins_for_every_meta_binding() {
    let snapshot = BrowserState::default().snapshot();
    for binding in &snapshot.key_bindings {
        if !binding.meta {
            continue;
        }
        assert!(
            snapshot.key_bindings.iter().any(|candidate| {
                candidate.ctrl
                    && !candidate.meta
                    && candidate.key == binding.key
                    && candidate.command == binding.command
            }),
            "missing Ctrl twin for Meta+{} ({})",
            binding.key,
            binding.command
        );
    }
}

#[test]
fn package_invokes_the_serialized_browser_command_boundary() {
    let package = browser_package();
    let baseline = BrowserState::default().snapshot();
    let restored = package
        .invoke_json(
            "snapshotRestore",
            serde_json::json!({"json": serde_json::to_string(&baseline).unwrap()}),
        )
        .unwrap();
    assert_eq!(restored["revision"], 1);
    let bookmark = package
        .invoke_json(
            "bookmarkCreate",
            serde_json::json!({"title": "Rust", "url": "https://rust-lang.org", "folderId": ""}),
        )
        .unwrap();
    assert_eq!(bookmark["bookmarks"][3]["id"], "bookmark-4");
    let bookmark = package
        .invoke_json(
            "bookmarkUpdate",
            serde_json::json!({"bookmarkId": "bookmark-4", "title": "Rust Docs", "url": "https://doc.rust-lang.org"}),
        )
        .unwrap();
    assert_eq!(bookmark["bookmarks"][3]["title"], "Rust Docs");
    let bookmark = package
        .invoke_json(
            "bookmarkMove",
            serde_json::json!({"bookmarkId": "bookmark-4", "index": 0}),
        )
        .unwrap();
    assert_eq!(bookmark["bookmarks"][0]["id"], "bookmark-4");
    let bookmark = package
        .invoke_json(
            "bookmarkRemove",
            serde_json::json!({"bookmarkId": "bookmark-4"}),
        )
        .unwrap();
    assert_eq!(bookmark["bookmarks"].as_array().unwrap().len(), 3);

    let workspace = package
        .invoke_json("workspaceCreate", serde_json::json!({"name": "Research"}))
        .unwrap();
    assert_eq!(workspace["activeWorkspaceId"], "workspace-2");
    // An empty space opens on a seeded new tab instead of an empty canvas.
    assert_eq!(workspace["activeTabId"], "tab-1");
    let created = package
        .invoke_json(
            "tabCreate",
            serde_json::json!({"workspaceId": "workspace-2", "url": "https://example.com"}),
        )
        .unwrap();
    assert_eq!(created["activeTabId"], "tab-2");
    let navigated = package
        .invoke_json(
            "tabNavigated",
            serde_json::json!({"tabId": "tab-2", "url": "https://example.com/docs", "title": "Docs"}),
        )
        .unwrap();
    assert_eq!(navigated["tabs"][1]["title"], "Docs");
    package
        .invoke_json(
            "tabSetPinned",
            serde_json::json!({"tabId":"tab-2","pinned":true}),
        )
        .unwrap();
    package
        .invoke_json(
            "tabNavigated",
            serde_json::json!({"tabId":"tab-2","url":"https://example.com/away","title":"Away"}),
        )
        .unwrap();
    let reset = package
        .invoke_json("tabReset", serde_json::json!({"tabId":"tab-2"}))
        .unwrap();
    assert_eq!(reset["tabs"][1]["url"], "https://example.com/docs");
    assert_eq!(reset["tabs"][1]["title"], "Docs");
    assert_eq!(reset["activeTabId"], "tab-2");
    assert_eq!(reset["tabs"][1]["suspended"], false);
    package
        .invoke_json(
            "tabSetPinned",
            serde_json::json!({"tabId":"tab-2","pinned":false}),
        )
        .unwrap();
    let activated = package
        .invoke_json("tabActivate", serde_json::json!({"tabId": "tab-2"}))
        .unwrap();
    assert_eq!(activated["activeTabId"], "tab-2");
    let keymapped = package
        .invoke_json("keymapSet", serde_json::json!({"bindings": []}))
        .unwrap();
    assert_eq!(keymapped["keyBindings"], serde_json::json!([]));
    let closed = package
        .invoke_json("tabClose", serde_json::json!({"tabId": "tab-2"}))
        .unwrap();
    // The space keeps its seeded tab; the window is never tabless.
    assert_eq!(closed["activeTabId"], "tab-1");
    let snapshot = package
        .invoke_json("browserSnapshot", serde_json::json!({}))
        .unwrap();
    assert_eq!(snapshot, closed);
}

#[test]
fn bookmarks_can_be_created_edited_reordered_and_removed() {
    let mut state = BrowserState::default();
    let created = state
        .create_bookmark("Rust", "https://www.rust-lang.org", "")
        .unwrap();
    assert_eq!(created.bookmarks[3].id, "bookmark-4");

    let edited = state
        .update_bookmark("bookmark-4", "Rust Language", "https://rust-lang.org/learn")
        .unwrap();
    assert_eq!(edited.bookmarks[3].title, "Rust Language");
    let moved = state.move_bookmark("bookmark-4", 0).unwrap();
    assert_eq!(moved.bookmarks[0].id, "bookmark-4");
    let removed = state.remove_bookmark("bookmark-4").unwrap();
    assert_eq!(
        removed
            .bookmarks
            .iter()
            .map(|bookmark| bookmark.id.as_str())
            .collect::<Vec<_>>(),
        vec!["bookmark-1", "bookmark-2", "bookmark-3"]
    );
}

#[test]
fn old_snapshot_without_bookmarks_restores_defaults_and_advances_ids() {
    let mut state = BrowserState::default();
    let old = r#"{"version":1,"revision":7,"workspaces":[{"id":"workspace-1","name":"Default"}],"tabs":[],"activeWorkspaceId":"workspace-1","activeTabId":null,"keyBindings":[]}"#;

    let restored = state.restore(old).unwrap();
    assert_eq!(restored.bookmarks.len(), 3);
    let created = state
        .create_bookmark("New", "https://new.example", "")
        .unwrap();
    assert_eq!(created.bookmarks.last().unwrap().id, "bookmark-4");
}

#[test]
fn old_snapshot_without_bookmarks_seeds_its_first_space_when_default_is_absent() {
    let mut state = BrowserState::default();
    let old = r#"{"version":1,"revision":7,"workspaces":[{"id":"custom","name":"First"},{"id":"other","name":"Other"}],"tabs":[],"activeWorkspaceId":"other","activeTabId":null,"keyBindings":[]}"#;
    let restored = serde_json::to_value(state.restore(old).unwrap()).unwrap();
    assert_eq!(restored["bookmarks"].as_array().unwrap().len(), 3);
    assert!(
        restored["bookmarks"]
            .as_array()
            .unwrap()
            .iter()
            .all(|item| item["workspaceId"] == "custom")
    );
}

#[test]
fn invalid_bookmark_ids_and_reorder_bounds_are_atomic() {
    let mut state = BrowserState::default();
    let before = state.snapshot();

    assert!(
        state
            .update_bookmark("bookmark-404", "Missing", "https://example.com")
            .is_err()
    );
    assert_eq!(state.snapshot(), before);
    assert!(state.remove_bookmark("bookmark-404").is_err());
    assert_eq!(state.snapshot(), before);
    assert!(state.move_bookmark("bookmark-1", 3).is_err());
    assert_eq!(state.snapshot(), before);
}

#[test]
fn bookmark_fields_and_restored_ids_are_validated() {
    let mut state = BrowserState::default();
    let before = state.snapshot();
    assert!(
        state
            .create_bookmark(" ", "https://example.com", "")
            .is_err()
    );
    assert!(state.create_bookmark("Example", " ", "").is_err());
    assert_eq!(state.snapshot(), before);

    let mut duplicate = before.clone();
    duplicate.bookmarks[1].id = "bookmark-1".into();
    assert!(
        state
            .restore(&serde_json::to_string(&duplicate).unwrap())
            .is_err()
    );
    assert_eq!(state.snapshot(), before);
}

#[test]
fn renaming_a_space_keeps_ids_and_rejects_empty_or_duplicate_names() {
    let mut state = BrowserState::default();
    let side = state.create_workspace("Side").unwrap().active_workspace_id;
    let renamed = state.rename_workspace(&side, "  Focus  ").unwrap();
    assert_eq!(
        renamed
            .workspaces
            .iter()
            .find(|workspace| workspace.id == side)
            .unwrap()
            .name,
        "Focus"
    );
    assert!(state.rename_workspace(&side, "   ").is_err());
    assert!(state.rename_workspace(&side, "Default").is_err());
    assert!(state.rename_workspace("missing", "Other").is_err());
}

#[test]
fn reordering_spaces_moves_only_the_named_entry() {
    let mut state = BrowserState::default();
    let default = state.snapshot().active_workspace_id.clone();
    let work = state.create_workspace("Work").unwrap().active_workspace_id;
    let life = state.create_workspace("Life").unwrap().active_workspace_id;
    let ordered = state.reorder_workspace(&life, 0).unwrap();
    assert_eq!(
        ordered
            .workspaces
            .iter()
            .map(|workspace| workspace.id.as_str())
            .collect::<Vec<_>>(),
        vec![life.as_str(), default.as_str(), work.as_str()]
    );
    assert!(state.reorder_workspace(&life, 9).is_err());
}

#[test]
fn deleting_a_space_migrates_tabs_bookmarks_and_activates_a_neighbor() {
    let mut state = BrowserState::default();
    let default = state.snapshot().active_workspace_id.clone();
    state.create_tab(&default, "https://keep.example").unwrap();
    let side = state.create_workspace("Side").unwrap().active_workspace_id;
    let side_tab = state
        .create_tab(&side, "https://move.example")
        .unwrap()
        .active_tab_id
        .unwrap();
    state
        .create_bookmark("Pinned page", "https://bookmark.example", "")
        .unwrap();
    // Bookmark lands on the active (Side) space; migrate with the delete.
    let removed = state.remove_workspace(&side).unwrap();
    assert!(
        removed
            .workspaces
            .iter()
            .all(|workspace| workspace.id != side)
    );
    assert_eq!(removed.active_workspace_id, default);
    assert!(
        removed
            .tabs
            .iter()
            .any(|tab| tab.id == side_tab && tab.workspace_id == default)
    );
    assert!(
        removed
            .bookmarks
            .iter()
            .any(|bookmark| bookmark.url == "https://bookmark.example"
                && bookmark.workspace_id == default)
    );
    assert!(state.remove_workspace(&default).is_err());
}

#[test]
fn created_spaces_take_palette_tints_while_default_stays_appearance_hued() {
    let mut state = BrowserState::default();
    let default = state.snapshot();
    assert_eq!(
        default
            .workspaces
            .iter()
            .find(|workspace| workspace.id == "workspace-1")
            .unwrap()
            .color,
        ""
    );

    let first = state
        .create_workspace("Work")
        .unwrap()
        .workspaces
        .iter()
        .find(|workspace| workspace.name == "Work")
        .unwrap()
        .color
        .clone();
    let second = state
        .create_workspace("Life")
        .unwrap()
        .workspaces
        .iter()
        .find(|workspace| workspace.name == "Life")
        .unwrap()
        .color
        .clone();
    assert_ne!(first, second);
    assert!(first.starts_with('#') && first.len() == 7);
    assert!(second.starts_with('#') && second.len() == 7);
}

#[test]
fn snapshots_from_before_space_colors_restore_without_the_field() {
    let mut state = BrowserState::default();
    let restored = state
        .restore(
            r#"{"version":1,"revision":1,
                "workspaces":[{"id":"workspace-1","name":"Default"}],
                "tabs":[],"bookmarks":[],
                "activeWorkspaceId":"workspace-1","activeTabId":null,
                "keyBindings":[]}"#,
        )
        .unwrap();
    assert_eq!(restored.workspaces[0].color, "");
}

#[test]
fn malformed_space_colors_are_rejected_on_restore() {
    let mut state = BrowserState::default();
    let error = state
        .restore(
            r#"{"version":1,"revision":1,
                "workspaces":[{"id":"workspace-1","name":"Default","color":"purple"}],
                "tabs":[],"bookmarks":[],
                "activeWorkspaceId":"workspace-1","activeTabId":null,
                "keyBindings":[]}"#,
        )
        .unwrap_err();
    assert!(error.to_string().contains("workspace color"));
}

#[test]
fn moving_and_removing_a_nested_folder_preserves_its_contents_and_their_ids() {
    let mut state = BrowserState::default();
    for (name, parent) in [
        ("Work", ""),
        ("Personal", ""),
        ("Notes", "folder-1"),
        ("2026", "folder-3"),
    ] {
        state.create_bookmark_folder(name, parent).unwrap();
    }
    state
        .create_bookmark("Example", "https://example.com", "folder-3")
        .unwrap();
    let moved = state
        .set_bookmark_folder_parent("folder-3", "folder-2")
        .unwrap();
    assert!(
        state
            .set_bookmark_folder_parent("folder-2", "folder-4")
            .is_err()
    );
    assert_eq!(state.snapshot().revision, moved.revision);
    let removed = state.remove_bookmark_folder("folder-3").unwrap();
    let restored = state
        .restore(&serde_json::to_string(&removed).unwrap())
        .unwrap();
    let child = restored
        .bookmark_folders
        .iter()
        .find(|f| f.id == "folder-4")
        .unwrap();
    assert_eq!(child.parent_folder_id, "folder-2");
    let page = restored.bookmarks.last().unwrap();
    assert_eq!(page.id, moved.bookmarks.last().unwrap().id);
    assert_eq!(page.folder_id, "folder-2");
    assert!(state.set_bookmark_folder_parent("folder-4", "").is_ok());
}

#[test]
fn bookmark_folders_organize_and_clean_up() {
    let mut state = BrowserState::default();
    let snapshot = state.create_bookmark_folder("News", "").unwrap();
    let folder_id = snapshot.bookmark_folders[0].id.clone();

    let snapshot = state
        .create_bookmark("Site", "https://site.example", &folder_id)
        .unwrap();
    assert_eq!(snapshot.bookmarks.last().unwrap().folder_id, folder_id);
    assert_eq!(snapshot.bookmark_folders[0].title, "News");

    state.rename_bookmark_folder(&folder_id, "Daily").unwrap();
    assert_eq!(
        state.snapshot().bookmark_folders[0].title,
        "Daily",
        "rename is visible in the snapshot"
    );

    // Unknown folders are rejected for both moves and creations.
    assert!(
        state
            .set_bookmark_folder(&snapshot.bookmarks[0].id, "folder-99")
            .is_err()
    );
    assert!(
        state
            .create_bookmark("X", "https://x.example", "folder-99")
            .is_err()
    );
    assert!(state.create_bookmark_folder("   ", "").is_err());

    // Deleting a folder promotes its bookmarks to the root instead of
    // dropping them.
    let snapshot = state.remove_bookmark_folder(&folder_id).unwrap();
    assert!(snapshot.bookmark_folders.is_empty());
    assert_eq!(snapshot.bookmarks.last().unwrap().folder_id, "");
    assert_eq!(snapshot.bookmarks.last().unwrap().title, "Site");

    // An old snapshot without folders restores cleanly.
    let mut legacy = serde_json::to_value(state.snapshot()).unwrap();
    legacy.as_object_mut().unwrap().remove("bookmarkFolders");
    let legacy_json = serde_json::to_string(&legacy).unwrap();
    let restored = state.restore(&legacy_json).unwrap();
    assert!(restored.bookmark_folders.is_empty());
    assert_eq!(restored.bookmarks.len(), snapshot.bookmarks.len());
}

#[test]
fn sidebar_item_retains_one_tab_through_navigation_close_and_restore() {
    let mut state = BrowserState::default();
    let bookmark = state.snapshot().bookmarks[0].clone();
    let opened = state.open_bookmark(&bookmark.id, "").unwrap();
    let id = opened.active_tab_id.clone().unwrap();
    let tab = opened.tabs.iter().find(|tab| tab.id == id).unwrap();
    assert!(tab.pinned);
    assert_eq!(tab.bookmark_id, bookmark.id);
    assert_eq!(tab.home_url, bookmark.url);
    state
        .navigate_tab(&id, "https://redirect.example/away", "Away")
        .unwrap();
    let reopened = state.open_bookmark(&bookmark.id, "").unwrap();
    assert_eq!(reopened.active_tab_id.as_deref(), Some(id.as_str()));
    assert_eq!(reopened.tabs.len(), 1);
    assert_eq!(reopened.tabs[0].url, "https://redirect.example/away");
    let closed = state.close_tab(&id).unwrap();
    assert!(
        closed
            .tabs
            .iter()
            .find(|tab| tab.id == id)
            .unwrap()
            .suspended
    );
    let mut restored = BrowserState::default();
    restored
        .restore(&serde_json::to_string(&closed).unwrap())
        .unwrap();
    let resumed = restored.open_bookmark(&bookmark.id, "").unwrap();
    assert_eq!(resumed.tabs.len(), closed.tabs.len());
    assert_eq!(resumed.active_tab_id.as_deref(), Some(id.as_str()));
    let tab = resumed.tabs.iter().find(|tab| tab.id == id).unwrap();
    assert!(!tab.suspended);
    assert_eq!(tab.url, bookmark.url);
}

#[test]
fn sidebar_item_adopts_an_existing_tab_without_an_extra_commit_or_row() {
    let mut state = BrowserState::default();
    let bookmark = state.snapshot().bookmarks[0].clone();
    let before = state.create_tab("workspace-1", &bookmark.url).unwrap();
    let id = before.active_tab_id.clone().unwrap();
    let opened = state.open_bookmark(&bookmark.id, &id).unwrap();
    assert_eq!(opened.revision, before.revision + 1);
    assert_eq!(opened.tabs.len(), before.tabs.len());
    assert_eq!(opened.active_tab_id.as_deref(), Some(id.as_str()));
    assert!(opened.tabs[0].pinned);
    assert_eq!(opened.tabs[0].bookmark_id, bookmark.id);
    assert_eq!(
        state
            .open_bookmark(&bookmark.id, "missing")
            .unwrap()
            .active_tab_id
            .as_deref(),
        Some(id.as_str())
    );
}

#[test]
fn sidebar_item_sessions_are_space_owned_and_reject_dangling_restore() {
    let mut state = BrowserState::default();
    let bookmark = state.snapshot().bookmarks[0].clone();
    let first = state
        .open_bookmark(&bookmark.id, "")
        .unwrap()
        .active_tab_id
        .unwrap();
    state.create_workspace("Second").unwrap();
    let before_foreign_open = state.snapshot();
    assert!(state.open_bookmark(&bookmark.id, &first).is_err());
    assert_eq!(state.snapshot(), before_foreign_open);
    let local_bookmark = state
        .create_bookmark("Second", "https://second.example", "")
        .unwrap()
        .bookmarks
        .last()
        .unwrap()
        .id
        .clone();
    let second = state
        .open_bookmark(&local_bookmark, &first)
        .unwrap()
        .active_tab_id
        .unwrap();
    assert_ne!(first, second);
    let before = state.snapshot();
    let mut invalid = before.clone();
    invalid
        .tabs
        .iter_mut()
        .find(|tab| tab.id == second)
        .unwrap()
        .bookmark_id = "missing".into();
    assert!(
        state
            .restore(&serde_json::to_string(&invalid).unwrap())
            .is_err()
    );
    assert_eq!(state.snapshot(), before);
    let mut duplicate = before.clone();
    let source = duplicate
        .tabs
        .iter()
        .find(|tab| tab.id == second)
        .unwrap()
        .clone();
    duplicate.tabs.push(yeoyu_core::domain::Tab {
        id: "duplicate".into(),
        ..source
    });
    assert!(
        state
            .restore(&serde_json::to_string(&duplicate).unwrap())
            .is_err()
    );
    assert_eq!(state.snapshot(), before);
    // Explicit moves carry the original owner and preserve both live pages.
    let moved = state.set_tab_workspace(&first, "workspace-2").unwrap();
    assert_eq!(
        state
            .snapshot()
            .tabs
            .iter()
            .find(|tab| tab.id == first)
            .unwrap()
            .bookmark_id,
        bookmark.id
    );
    assert_eq!(moved.tabs.len(), before.tabs.len());
}

#[test]
fn editing_and_removing_sidebar_items_keeps_live_pages_and_does_not_revive_closed_ones() {
    let mut state = BrowserState::default();
    let bookmark = state.snapshot().bookmarks[0].clone();
    let first = state
        .open_bookmark(&bookmark.id, "")
        .unwrap()
        .active_tab_id
        .unwrap();
    state.close_tab(&first).unwrap();
    state
        .update_bookmark(&bookmark.id, "Renamed", "https://new.example/home")
        .unwrap();
    let closed = state
        .snapshot()
        .tabs
        .into_iter()
        .find(|tab| tab.id == first)
        .unwrap();
    assert_eq!(closed.url, "https://new.example/home");
    assert_eq!(closed.home_title, "Renamed");
    let other_bookmark = state
        .create_bookmark("Live", "https://live.example", "")
        .unwrap()
        .bookmarks
        .last()
        .unwrap()
        .id
        .clone();
    let live = state
        .open_bookmark(&other_bookmark, "")
        .unwrap()
        .active_tab_id
        .unwrap();
    let removed = state.remove_bookmark(&bookmark.id).unwrap();
    assert!(!removed.tabs.iter().any(|tab| tab.id == first));
    let removed = state.remove_bookmark(&other_bookmark).unwrap();
    let tab = removed.tabs.iter().find(|tab| tab.id == live).unwrap();
    assert!(!tab.pinned);
    assert!(tab.bookmark_id.is_empty());
    assert_eq!(removed.active_tab_id.as_deref(), Some(live.as_str()));
    assert!(state.open_bookmark(&bookmark.id, "").is_err());
}

#[test]
fn failed_sidebar_open_is_atomic_and_old_snapshots_need_no_owner_field() {
    let mut state = BrowserState::default();
    let bookmark = state.snapshot().bookmarks[0].id.clone();
    let mut value =
        serde_json::to_value(state.create_tab("workspace-1", "about:blank").unwrap()).unwrap();
    value["tabs"][0]
        .as_object_mut()
        .unwrap()
        .remove("bookmarkId");
    state.restore(&value.to_string()).unwrap();
    assert!(state.snapshot().tabs[0].bookmark_id.is_empty());
    value = serde_json::to_value(state.snapshot()).unwrap();
    value["revision"] = serde_json::json!(u32::MAX - 1);
    state.restore(&value.to_string()).unwrap();
    let before = state.snapshot();
    assert!(state.open_bookmark(&bookmark, "").is_err());
    assert_eq!(state.snapshot(), before);
}

#[test]
fn bookmarks_and_folders_belong_to_the_space_where_they_are_created() {
    let mut state = BrowserState::default();
    let fresh = serde_json::to_value(state.create_workspace("Second").unwrap()).unwrap();
    assert!(
        fresh["bookmarks"]
            .as_array()
            .unwrap()
            .iter()
            .all(|item| item["workspaceId"] == "workspace-1")
    );
    assert!(fresh["bookmarkFolders"].as_array().unwrap().is_empty());
    state.create_bookmark_folder("Research", "").unwrap();
    let created = serde_json::to_value(
        state
            .create_bookmark("Local", "https://local.example", "folder-1")
            .unwrap(),
    )
    .unwrap();
    assert_eq!(created["bookmarks"][3]["workspaceId"], "workspace-2");
    assert_eq!(created["bookmarkFolders"][0]["workspaceId"], "workspace-2");
    state.open_bookmark("bookmark-4", "").unwrap();
    let switched = state.activate_workspace("workspace-1").unwrap();
    assert!(state.open_bookmark("bookmark-4", "").is_err());
    assert_eq!(state.snapshot(), switched);
    state.open_bookmark("bookmark-1", "").unwrap();
}

#[test]
fn foreign_bookmark_and_folder_mutations_fail_atomically() {
    let mut state = BrowserState::default();
    state.create_bookmark_folder("First", "").unwrap();
    state.create_workspace("Second").unwrap();
    state.create_bookmark_folder("Second", "").unwrap();
    state
        .create_bookmark("Second", "https://second.example", "folder-2")
        .unwrap();
    let before = state.snapshot();
    assert!(state.open_bookmark("bookmark-1", "").is_err());
    assert_eq!(state.snapshot(), before);
    assert!(
        state
            .update_bookmark("bookmark-1", "Changed", "https://changed.example")
            .is_err()
    );
    assert_eq!(state.snapshot(), before);
    assert!(state.remove_bookmark("bookmark-1").is_err());
    assert_eq!(state.snapshot(), before);
    assert!(state.move_bookmark("bookmark-1", 0).is_err());
    assert_eq!(state.snapshot(), before);
    assert!(state.set_bookmark_folder("bookmark-1", "folder-2").is_err());
    assert_eq!(state.snapshot(), before);
    assert!(state.set_bookmark_folder("bookmark-4", "folder-1").is_err());
    assert_eq!(state.snapshot(), before);
    assert!(
        state
            .create_bookmark("Foreign folder", "https://foreign.example", "folder-1")
            .is_err()
    );
    assert_eq!(state.snapshot(), before);
    assert!(state.rename_bookmark_folder("folder-1", "Changed").is_err());
    assert_eq!(state.snapshot(), before);
    assert!(state.remove_bookmark_folder("folder-1").is_err());
    assert_eq!(state.snapshot(), before);
    assert_eq!(
        state
            .create_bookmark("Next", "https://next.example", "")
            .unwrap()
            .bookmarks
            .last()
            .unwrap()
            .id,
        "bookmark-5"
    );
}

#[test]
fn a_folder_drop_binds_the_live_tab_and_moves_its_saved_home_without_duplication() {
    let mut state = BrowserState::default();
    state.create_bookmark_folder("Work", "").unwrap();
    state.create_bookmark_folder("Nested", "folder-1").unwrap();
    let page = "https://example.com/first";
    let second = "https://example.com/second";
    state.create_tab("workspace-1", page).unwrap();
    state.navigate_tab("tab-1", page, "First").unwrap();
    let before = state.snapshot();
    let pinned = state.pin_tab_to_folder("tab-1", "folder-1").unwrap();
    assert_eq!(pinned.revision, before.revision + 1);
    assert_eq!(pinned.bookmarks.len(), before.bookmarks.len() + 1);
    assert_eq!(pinned.active_tab_id, before.active_tab_id);
    assert_eq!(pinned.tabs.len(), 1);
    assert!(pinned.tabs[0].pinned);
    assert_eq!(pinned.tabs[0].bookmark_id, "bookmark-4");
    assert_eq!(pinned.bookmarks.last().unwrap().folder_id, "folder-1");
    state.navigate_tab("tab-1", second, "Second").unwrap();
    let moved = state.pin_tab_to_folder("tab-1", "folder-2").unwrap();
    let restored = state
        .restore(&serde_json::to_string(&moved).unwrap())
        .unwrap();
    assert_eq!(restored.tabs[0].url, second);
    assert_eq!(restored.bookmarks.len(), pinned.bookmarks.len());
    let saved = restored.bookmarks.last().unwrap();
    assert_eq!(saved.id, restored.tabs[0].bookmark_id);
    assert_eq!(saved.url, page);
    assert_eq!(saved.title, "First");
    assert_eq!(saved.folder_id, "folder-2");
}

#[test]
fn folder_drops_reject_private_panel_stale_and_foreign_targets_atomically() {
    let mut state = BrowserState::default();
    state.create_bookmark_folder("Work", "").unwrap();
    state
        .create_tab("workspace-1", "https://example.com")
        .unwrap();
    state
        .create_private_tab("workspace-1", "https://private.example")
        .unwrap();
    state
        .create_panel_tab("workspace-1", "https://panel.example", false)
        .unwrap();
    let before = serde_json::to_value(state.snapshot()).unwrap();
    for (tab, folder) in [
        ("tab-2", "folder-1"),
        ("tab-3", "folder-1"),
        ("tab-1", "gone"),
        ("tab-1", ""),
    ] {
        assert!(state.pin_tab_to_folder(tab, folder).is_err());
        assert_eq!(serde_json::to_value(state.snapshot()).unwrap(), before);
    }
    state.create_workspace("Other").unwrap();
    state.create_bookmark_folder("Other", "").unwrap();
    let before = serde_json::to_value(state.snapshot()).unwrap();
    for folder in ["folder-1", "folder-2"] {
        assert!(state.pin_tab_to_folder("tab-1", folder).is_err());
        assert_eq!(serde_json::to_value(state.snapshot()).unwrap(), before);
    }
}

#[test]
fn moving_a_bound_pin_transfers_its_bookmark_and_clears_the_source_folder() {
    let mut state = BrowserState::default();
    state.create_bookmark_folder("First", "").unwrap();
    state.set_bookmark_folder("bookmark-1", "folder-1").unwrap();
    let id = state
        .open_bookmark("bookmark-1", "")
        .unwrap()
        .active_tab_id
        .unwrap();
    let home = state.snapshot().tabs[0].home_url.clone();
    state
        .navigate_tab(&id, "https://away.example", "Away")
        .unwrap();
    state.create_workspace("Second").unwrap();
    let moved = serde_json::to_value(state.set_tab_workspace(&id, "workspace-2").unwrap()).unwrap();
    assert_eq!(moved["bookmarks"][0]["workspaceId"], "workspace-2");
    assert_eq!(moved["bookmarks"][0]["folderId"], "");
    assert_eq!(moved["bookmarkFolders"][0]["workspaceId"], "workspace-1");
    let tab = moved["tabs"]
        .as_array()
        .unwrap()
        .iter()
        .find(|tab| tab["id"] == id)
        .unwrap();
    assert_eq!(tab["bookmarkId"], "bookmark-1");
    assert_eq!(tab["url"], "https://away.example");
    assert_eq!(tab["homeUrl"], home);
    assert_eq!(
        state
            .open_bookmark("bookmark-1", "")
            .unwrap()
            .active_tab_id
            .as_deref(),
        Some(id.as_str())
    );
    state.restore(&moved.to_string()).unwrap();
    let removed = state.remove_bookmark("bookmark-1").unwrap();
    let tab = removed.tabs.iter().find(|tab| tab.id == id).unwrap();
    assert!(!tab.pinned);
    assert!(tab.bookmark_id.is_empty());
    assert_eq!(tab.url, "https://away.example");
}

#[test]
fn a_bound_favorite_stays_global_and_transfers_ownership_when_demoted() {
    for demotion in ["pin", "ordinary", "move"] {
        let mut state = BrowserState::default();
        state.create_bookmark_folder("First", "").unwrap();
        state.set_bookmark_folder("bookmark-1", "folder-1").unwrap();
        let id = state
            .open_bookmark("bookmark-1", "")
            .unwrap()
            .active_tab_id
            .unwrap();
        let home = state.snapshot().tabs[0].home_url.clone();
        state.set_tab_favorite(&id, true).unwrap();
        state
            .navigate_tab(&id, "https://away.example", "Away")
            .unwrap();
        state.create_workspace("Second").unwrap();
        let activated = state.activate_tab(&id).unwrap();
        assert_eq!(activated.active_workspace_id, "workspace-2");
        let before = state.snapshot();
        assert!(state.open_bookmark("bookmark-1", "").is_err());
        assert_eq!(state.snapshot(), before);
        let changed = match demotion {
            "pin" => state.set_tab_pinned(&id, true).unwrap(),
            "ordinary" => state.set_tab_favorite(&id, false).unwrap(),
            _ => state.set_tab_workspace(&id, "workspace-2").unwrap(),
        };
        let changed = serde_json::to_value(changed).unwrap();
        assert_eq!(
            changed["bookmarks"][0]["workspaceId"], "workspace-2",
            "{demotion}"
        );
        assert_eq!(changed["bookmarks"][0]["folderId"], "", "{demotion}");
        let tab = changed["tabs"]
            .as_array()
            .unwrap()
            .iter()
            .find(|tab| tab["id"] == id)
            .unwrap();
        assert_eq!(tab["bookmarkId"], "bookmark-1");
        assert_eq!(tab["url"], "https://away.example");
        assert_eq!(tab["workspaceId"], "workspace-2");
        assert_eq!(tab["favorite"], false);
        if demotion != "ordinary" {
            assert_eq!(tab["homeUrl"], home);
        }
        state.restore(&changed.to_string()).unwrap();
    }
}

fn legacy_bookmark_library() -> serde_json::Value {
    let mut state = BrowserState::default();
    state.create_bookmark_folder("Research", "").unwrap();
    state.set_bookmark_folder("bookmark-1", "folder-1").unwrap();
    state.open_bookmark("bookmark-1", "").unwrap();
    state
        .navigate_tab("tab-1", "https://away.example", "Away")
        .unwrap();
    state.create_workspace("Second").unwrap();
    state.create_workspace("Untouched").unwrap();
    let mut legacy = serde_json::to_value(state.snapshot()).unwrap();
    for key in ["bookmarks", "bookmarkFolders"] {
        for item in legacy[key].as_array_mut().unwrap() {
            item.as_object_mut().unwrap().remove("workspaceId");
        }
    }
    let mut second = legacy["tabs"][0].clone();
    second["id"] = serde_json::json!("tab-100");
    second["workspaceId"] = serde_json::json!("workspace-2");
    legacy["tabs"].as_array_mut().unwrap().push(second);
    legacy
}

#[test]
fn legacy_bookmarks_migrate_only_to_bound_spaces_with_stable_folder_and_tab_ids() {
    let legacy = legacy_bookmark_library();
    let mut state = BrowserState::default();
    let restored = serde_json::to_value(state.restore(&legacy.to_string()).unwrap()).unwrap();
    assert_eq!(restored["activeWorkspaceId"], "workspace-3");
    assert_eq!(restored["bookmarks"].as_array().unwrap().len(), 4);
    assert_eq!(restored["bookmarkFolders"].as_array().unwrap().len(), 2);
    assert_eq!(restored["bookmarks"][0]["workspaceId"], "workspace-1");
    assert_eq!(restored["bookmarks"][1]["workspaceId"], "workspace-1");
    assert_eq!(restored["bookmarks"][2]["workspaceId"], "workspace-1");
    assert_eq!(restored["bookmarks"][3]["id"], "bookmark-4");
    assert_eq!(restored["bookmarks"][3]["workspaceId"], "workspace-2");
    assert_eq!(restored["bookmarks"][3]["folderId"], "folder-2");
    assert_eq!(restored["bookmarkFolders"][0]["workspaceId"], "workspace-1");
    assert_eq!(restored["bookmarkFolders"][1]["workspaceId"], "workspace-2");
    assert_eq!(restored["bookmarkFolders"][1]["title"], "Research");
    assert_eq!(restored["tabs"].as_array().unwrap().len(), 4);
    assert_eq!(restored["tabs"][0], legacy["tabs"][0]);
    assert_eq!(restored["tabs"][3]["id"], "tab-100");
    assert_eq!(restored["tabs"][3]["bookmarkId"], "bookmark-4");
    assert_eq!(restored["tabs"][3]["url"], "https://away.example");
    let mut again = serde_json::to_value(state.restore(&restored.to_string()).unwrap()).unwrap();
    again["revision"] = restored["revision"].clone();
    assert_eq!(again, restored);
    assert_eq!(
        state
            .create_bookmark("Next", "https://next.example", "")
            .unwrap()
            .bookmarks
            .last()
            .unwrap()
            .id,
        "bookmark-5"
    );
    assert_eq!(
        state
            .create_bookmark_folder("Next", "")
            .unwrap()
            .bookmark_folders
            .last()
            .unwrap()
            .id,
        "folder-3"
    );
}

#[test]
fn unbound_legacy_library_uses_default_or_first_space_regardless_of_active_space() {
    for keep_default in [true, false] {
        let mut legacy = legacy_bookmark_library();
        legacy["tabs"] = serde_json::json!([]);
        legacy["activeTabId"] = serde_json::Value::Null;
        for workspace in legacy["workspaces"].as_array_mut().unwrap() {
            workspace["lastActiveTabId"] = serde_json::Value::Null;
        }
        if !keep_default {
            legacy["workspaces"].as_array_mut().unwrap().remove(0);
        }
        let expected = if keep_default {
            "workspace-1"
        } else {
            "workspace-2"
        };
        let mut state = BrowserState::default();
        let restored = serde_json::to_value(state.restore(&legacy.to_string()).unwrap()).unwrap();
        assert_eq!(restored["bookmarks"].as_array().unwrap().len(), 3);
        assert!(
            restored["bookmarks"]
                .as_array()
                .unwrap()
                .iter()
                .all(|item| item["workspaceId"] == expected)
        );
        assert_eq!(restored["bookmarkFolders"][0]["workspaceId"], expected);
    }
}

#[test]
fn invalid_explicit_bookmark_scope_folder_or_tab_ownership_is_rejected_atomically() {
    let mut state = BrowserState::default();
    state.create_bookmark_folder("First", "").unwrap();
    state.set_bookmark_folder("bookmark-1", "folder-1").unwrap();
    let id = state
        .open_bookmark("bookmark-1", "")
        .unwrap()
        .active_tab_id
        .unwrap();
    state.create_workspace("Second").unwrap();
    let before = state.snapshot();
    let valid = serde_json::to_value(&before).unwrap();
    for (collection, workspace) in [
        ("bookmarks", "missing"),
        ("bookmarkFolders", "missing"),
        ("bookmarkFolders", "workspace-2"),
        ("bookmarks", "workspace-2"),
    ] {
        let mut invalid = valid.clone();
        invalid[collection][0]["workspaceId"] = serde_json::json!(workspace);
        assert!(
            state.restore(&invalid.to_string()).is_err(),
            "{collection} -> {workspace}"
        );
        assert_eq!(state.snapshot(), before);
    }
    let mut invalid = valid;
    invalid["tabs"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .find(|tab| tab["id"] == id)
        .unwrap()["workspaceId"] = serde_json::json!("workspace-2");
    invalid["workspaces"][0]["lastActiveTabId"] = serde_json::Value::Null;
    assert!(state.restore(&invalid.to_string()).is_err());
    assert_eq!(state.snapshot(), before);
}

#[test]
fn private_tabs_stay_unsaved_and_cannot_become_favorites_or_pins() {
    let mut state = BrowserState::default();
    let id = state
        .create_private_tab("workspace-1", "https://example.com")
        .unwrap()
        .active_tab_id
        .unwrap()
        .clone();
    let tab = state
        .snapshot()
        .tabs
        .into_iter()
        .find(|tab| tab.id == id)
        .unwrap();
    assert!(tab.private, "the requested tab must be private");
    assert!(!tab.favorite && !tab.pinned && tab.bookmark_id.is_empty());
    assert!(state.set_tab_favorite(&id, true).is_err());
    assert!(state.set_tab_pinned(&id, true).is_err());
    // Ordinary creation is untouched by the private entry point.
    let ordinary = state.create_tab("workspace-1", "https://ordinary.example");
    assert!(!ordinary.unwrap().active_tab_id.is_none());
}

#[test]
fn restoring_a_snapshot_drops_private_tabs_and_their_active_pointers() {
    let mut state = BrowserState::default();
    let ordinary = state
        .create_tab("workspace-1", "https://example.com")
        .unwrap()
        .active_tab_id
        .unwrap();
    let private = state
        .create_private_tab("workspace-1", "https://private.example")
        .unwrap()
        .active_tab_id
        .unwrap();
    let saved = serde_json::to_string(&state.snapshot()).unwrap();
    let mut recovery = BrowserState::default();
    let restored = serde_json::to_value(recovery.restore(&saved).unwrap()).unwrap();
    let tabs = restored["tabs"].as_array().unwrap();
    assert!(
        tabs.iter().any(|tab| tab["id"] == ordinary.as_str()),
        "ordinary tabs survive"
    );
    assert!(
        tabs.iter().all(|tab| tab["id"] != private.as_str()),
        "private tabs never restore"
    );
    assert!(tabs.iter().all(|tab| tab["private"] != true));
    assert_ne!(
        restored["activeTabId"].as_str(),
        Some(private.as_str()),
        "the active pointer must not reference a dropped private tab"
    );
}

#[test]
fn bookmark_open_in_private_mode_creates_a_private_tab_without_reuse() {
    let mut state = BrowserState::default();
    let bookmark_id = state
        .create_bookmark("Example", "https://example.com", "")
        .unwrap()
        .bookmarks
        .last()
        .unwrap()
        .id
        .clone();
    let ordinary = state
        .create_tab("workspace-1", "https://example.com")
        .unwrap()
        .active_tab_id
        .unwrap();
    let snapshot = state.open_bookmark_in_private(&bookmark_id).unwrap();
    let active_id = snapshot.active_tab_id.clone().unwrap();
    assert_ne!(
        active_id, ordinary,
        "an ordinary live session is not reused"
    );
    let tab = snapshot
        .tabs
        .iter()
        .find(|tab| tab.id == active_id)
        .unwrap();
    assert!(tab.private);
    assert!(!tab.pinned && !tab.favorite && tab.bookmark_id.is_empty());
    assert_eq!(tab.url, "https://example.com");
    let untouched = snapshot.tabs.iter().find(|tab| tab.id == ordinary).unwrap();
    assert!(untouched.bookmark_id.is_empty());
}

fn split_save(
    name: &str,
    orientation: &str,
    ratio_milli: u32,
) -> yeoyu_core::domain::SplitGroupSave {
    yeoyu_core::domain::SplitGroupSave {
        extra_panes: Vec::new(),
        cross_ratio_milli: 500,
        split_group_id: None,
        name: name.into(),
        orientation: orientation.into(),
        ratio_milli,
        first_title: "First".into(),
        first_url: "https://first.example".into(),
        second_title: "Second".into(),
        second_url: "https://second.example".into(),
    }
}

#[test]
fn live_grid_save_checks_every_pane_and_round_trips_geometry() {
    let mut state = BrowserState::default();
    let space = "workspace-1";
    let mut ids = Vec::new();
    for path in ["a", "b", "c", "d"] {
        ids.push(
            state
                .create_tab(space, &format!("https://example.com/{path}"))
                .unwrap()
                .active_tab_id
                .unwrap(),
        );
    }
    let private = state
        .create_private_tab(space, "https://example.com/private")
        .unwrap()
        .active_tab_id
        .unwrap();
    let save = |pane_ids| yeoyu_core::SplitGroupSaveInput {
        workspace_id: space.into(),
        pane_ids,
        name: "Grid".into(),
        split_group_id: None,
        orientation: "vertical".into(),
        ratio_milli: 630,
        cross_ratio_milli: 380,
    };
    for i in 0..4 {
        let mut mixed = ids.clone();
        mixed[i] = private.clone();
        assert!(state.save_live_split(save(mixed)).is_err());
    }
    assert!(state.snapshot().split_groups.is_empty());
    for count in [3, 4] {
        let snapshot = state.save_live_split(save(ids[..count].to_vec())).unwrap();
        let group = snapshot.split_groups.last().unwrap();
        assert_eq!(group.extra_panes.len(), count - 2);
        assert_eq!(group.extra_panes[0].url, "https://example.com/c");
        assert_eq!((group.ratio_milli, group.cross_ratio_milli), (630, 380));
        let json = serde_json::to_string(&snapshot).unwrap();
        let restored = state.restore(&json).unwrap();
        assert_eq!(restored.split_groups, snapshot.split_groups);
        let mut rename = save(vec![]);
        rename.split_group_id = Some(group.id.clone());
        rename.name = "Again".into();
        let renamed = state.save_live_split(rename).unwrap();
        assert_eq!(
            renamed.split_groups.last().unwrap().extra_panes,
            group.extra_panes
        );
        assert!(
            !serde_json::to_string(&renamed.split_groups)
                .unwrap()
                .contains("example.com/private")
        );
    }
    let mut invalid = serde_json::to_value(state.snapshot()).unwrap();
    invalid["splitGroups"][0]["crossRatioMilli"] = 800.into();
    assert!(state.restore(&invalid.to_string()).is_err());
}

#[test]
fn split_group_save_creates_in_active_workspace_and_remove_drops_it() {
    let mut state = BrowserState::default();
    let snapshot = state
        .save_split_group(split_save("Research", "horizontal", 500))
        .unwrap();
    let group = snapshot.split_groups.last().unwrap();
    assert_eq!(group.id, "split-1");
    assert_eq!(group.workspace_id, "workspace-1");
    assert_eq!(group.name, "Research");
    assert_eq!(group.orientation, "horizontal");
    assert_eq!(group.ratio_milli, 500);
    let removed = state.remove_split_group(&group.id).unwrap();
    assert!(removed.split_groups.is_empty());
    assert!(state.remove_split_group("split-1").is_err());
}

#[test]
fn split_group_save_rejects_invalid_fields() {
    let mut state = BrowserState::default();
    assert!(
        state
            .save_split_group(split_save("  ", "horizontal", 500))
            .is_err()
    );
    assert!(
        state
            .save_split_group(split_save("X", "diagonal", 500))
            .is_err()
    );
    assert!(
        state
            .save_split_group(split_save("X", "horizontal", 249))
            .is_err()
    );
    assert!(
        state
            .save_split_group(split_save("X", "horizontal", 751))
            .is_err()
    );
    let mut missing_url = split_save("X", "horizontal", 500);
    missing_url.second_url = "  ".into();
    assert!(state.save_split_group(missing_url).is_err());
    assert!(state.snapshot().split_groups.is_empty());
}

#[test]
fn split_group_upsert_updates_in_place_and_keeps_binding() {
    let mut state = BrowserState::default();
    let first = state
        .save_split_group(split_save("A", "horizontal", 500))
        .unwrap();
    let id = first.split_groups.last().unwrap().id.clone();
    // create_workspace auto-activates the new space.
    state.create_workspace("Work").unwrap();
    let mut edit = split_save("A renamed", "vertical", 300);
    edit.split_group_id = Some(id.clone());
    let updated = state.save_split_group(edit).unwrap();
    let group = updated.split_groups.iter().find(|g| g.id == id).unwrap();
    assert_eq!(group.name, "A renamed");
    assert_eq!(group.orientation, "vertical");
    assert_eq!(group.ratio_milli, 300);
    assert_eq!(
        group.workspace_id, "workspace-1",
        "updates keep the original binding"
    );
    assert!(
        state
            .save_split_group(split_save("B", "horizontal", 500))
            .is_ok()
    );
    let created_in_active = state.snapshot().split_groups.last().unwrap().clone();
    assert_eq!(created_in_active.workspace_id, "workspace-2");
    assert_eq!(created_in_active.id, "split-2");
}

#[test]
fn split_group_cap_is_twenty_per_workspace() {
    let mut state = BrowserState::default();
    for index in 0..20 {
        state
            .save_split_group(split_save(&format!("G{index}"), "horizontal", 500))
            .unwrap();
    }
    assert!(
        state
            .save_split_group(split_save("G21", "horizontal", 500))
            .is_err()
    );
    state.create_workspace("Work").unwrap();
    state.activate_workspace("workspace-2").unwrap();
    assert!(
        state
            .save_split_group(split_save("Other", "horizontal", 500))
            .is_ok()
    );
}

#[test]
fn restore_derives_next_split_group_id_and_old_snapshots_need_no_field() {
    let mut state = BrowserState::default();
    let saved = state
        .save_split_group(split_save("Kept", "vertical", 620))
        .unwrap();
    let mut exported = serde_json::to_value(&saved).unwrap();
    let legacy = exported["splitGroups"][0].as_object_mut().unwrap();
    legacy.remove("extraPanes");
    legacy.remove("crossRatioMilli");
    let migrated = state.restore(&exported.to_string()).unwrap();
    assert_eq!(migrated.split_groups, saved.split_groups);
    let next = state
        .save_split_group(split_save("After", "horizontal", 400))
        .unwrap();
    let ids: Vec<&str> = next.split_groups.iter().map(|g| g.id.as_str()).collect();
    assert_eq!(
        ids,
        vec!["split-1", "split-2"],
        "restored id counters continue after saved groups"
    );
    exported.as_object_mut().unwrap().remove("splitGroups");
    state.restore(&exported.to_string()).unwrap();
    assert!(state.snapshot().split_groups.is_empty());
    let next = state
        .save_split_group(split_save("Fresh", "horizontal", 500))
        .unwrap();
    assert_eq!(next.split_groups.last().unwrap().id, "split-1");
}

#[test]
fn tab_rename_sets_custom_title_and_empty_title_releases_it() {
    let mut state = BrowserState::default();
    let id = state
        .create_tab("workspace-1", "https://example.com/home")
        .unwrap()
        .active_tab_id
        .unwrap();
    state
        .navigate_tab(&id, "https://example.com/home", "Home")
        .unwrap();
    let renamed = state.rename_tab(&id, "  Research plan  ").unwrap();
    let tab = renamed.tabs.iter().find(|tab| tab.id == id).unwrap();
    assert_eq!(tab.custom_title, "Research plan");
    // The engine title stays untouched so search and inner logic keep seeing
    // the page title; display layers prefer the override.
    assert_eq!(tab.title, "Home");
    let released = state.rename_tab(&id, "").unwrap();
    let tab = released.tabs.iter().find(|tab| tab.id == id).unwrap();
    assert_eq!(tab.custom_title, "");
    assert!(state.rename_tab("missing", "X").is_err());
}

#[test]
fn tab_rename_survives_same_site_navigation_and_releases_on_new_site() {
    let mut state = BrowserState::default();
    let id = state
        .create_tab("workspace-1", "https://example.com/home")
        .unwrap()
        .active_tab_id
        .unwrap();
    state
        .navigate_tab(&id, "https://example.com/home", "Home")
        .unwrap();
    state.rename_tab(&id, "Docs").unwrap();
    // Same URL with a changed page title keeps the user's name.
    let same = state
        .navigate_tab(&id, "https://example.com/home", "Home — Example")
        .unwrap();
    let tab = same.tabs.iter().find(|tab| tab.id == id).unwrap();
    assert_eq!(tab.custom_title, "Docs");
    // In-site navigation keeps it (SPAs fire location changes per route).
    let route = state
        .navigate_tab(&id, "https://example.com/other/page", "Other")
        .unwrap();
    let tab = route.tabs.iter().find(|tab| tab.id == id).unwrap();
    assert_eq!(tab.custom_title, "Docs");
    // Leaving the site releases it.
    let away = state
        .navigate_tab(&id, "https://another.example/away", "Away")
        .unwrap();
    let tab = away.tabs.iter().find(|tab| tab.id == id).unwrap();
    assert_eq!(tab.custom_title, "");
}

#[test]
fn tab_rename_persists_through_snapshot_roundtrip() {
    let mut state = BrowserState::default();
    let id = state
        .create_tab("workspace-1", "https://example.com/home")
        .unwrap()
        .active_tab_id
        .unwrap();
    state.rename_tab(&id, "Kept").unwrap();
    let saved = serde_json::to_value(state.snapshot()).unwrap();
    let mut restored_state = BrowserState::default();
    restored_state.restore(&saved.to_string()).unwrap();
    let restored = restored_state.snapshot();
    let tab = restored.tabs.iter().find(|tab| tab.id == id).unwrap();
    assert_eq!(tab.custom_title, "Kept");
    // Legacy snapshots without the field restore as unnamed tabs.
    let mut legacy = serde_json::to_value(state.snapshot()).unwrap();
    legacy["tabs"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .for_each(|tab| {
            tab.as_object_mut().unwrap().remove("customTitle");
        });
    let mut legacy_state = BrowserState::default();
    legacy_state.restore(&legacy.to_string()).unwrap();
    let legacy_snapshot = legacy_state.snapshot();
    let tab = legacy_snapshot
        .tabs
        .iter()
        .find(|tab| tab.id == id)
        .unwrap();
    assert_eq!(tab.custom_title, "");
}

#[test]
fn panel_creation_keeps_the_working_set_and_never_activates() {
    let mut state = BrowserState::default();
    let active = state
        .create_tab("workspace-1", "https://example.com/start")
        .unwrap()
        .active_tab_id
        .unwrap();
    let before = state.snapshot();
    let after = state
        .create_panel_tab("workspace-1", "https://panel.example", false)
        .unwrap();
    let panel = after
        .tabs
        .iter()
        .find(|tab| tab.panel)
        .expect("the panel tab exists");
    assert_eq!(panel.url, "https://panel.example");
    assert!(!panel.favorite && !panel.pinned && !panel.suspended);
    // The user's active tab, space, and remembered tab stay untouched.
    assert_eq!(after.active_tab_id, Some(active.clone()));
    assert_eq!(after.active_workspace_id, before.active_workspace_id);
    assert_eq!(
        after.workspaces[0].last_active_tab_id,
        before.workspaces[0].last_active_tab_id
    );
    // Panels never enter the content rotation.
    assert!(state.activate_tab(&panel.id).is_err());
    assert!(state.set_tab_favorite(&panel.id, true).is_err());
    assert!(state.set_tab_pinned(&panel.id, true).is_err());
}

#[test]
fn panel_close_removes_the_row_and_keeps_the_active_tab() {
    let mut state = BrowserState::default();
    let active = state
        .create_tab("workspace-1", "https://example.com/start")
        .unwrap()
        .active_tab_id
        .unwrap();
    let panel_id = state
        .create_panel_tab("workspace-1", "https://panel.example", false)
        .unwrap()
        .tabs
        .iter()
        .find(|tab| tab.panel)
        .unwrap()
        .id
        .clone();
    let closed = state.close_tab(&panel_id).unwrap();
    assert!(closed.tabs.iter().all(|tab| tab.id != panel_id));
    assert_eq!(closed.active_tab_id, Some(active));
}

#[test]
fn panel_survives_restart_while_private_panels_do_not() {
    let mut state = BrowserState::default();
    state
        .create_tab("workspace-1", "https://example.com/start")
        .unwrap();
    state
        .create_panel_tab("workspace-1", "https://panel.example", false)
        .unwrap();
    state
        .create_panel_tab("workspace-1", "https://secret.example", true)
        .unwrap();
    let saved = serde_json::to_value(state.snapshot()).unwrap();
    let mut restored_state = BrowserState::default();
    restored_state.restore(&saved.to_string()).unwrap();
    let restored = restored_state.snapshot();
    let panels: Vec<_> = restored.tabs.iter().filter(|tab| tab.panel).collect();
    assert_eq!(panels.len(), 1);
    assert_eq!(panels[0].url, "https://panel.example");
    assert!(!panels[0].private);
    // A space whose ordinary tabs are gone never promotes a panel into the
    // content area: closing the last ordinary tab seeds a fresh active tab.
    let mut drained = restored_state.clone();
    let start = drained.snapshot().active_tab_id.unwrap();
    let seeded = drained.close_tab(&start).unwrap();
    assert!(
        seeded
            .active_tab_id
            .and_then(|id| seeded.tabs.iter().find(|tab| tab.id == id))
            .map(|tab| !tab.panel && !tab.private)
            .unwrap_or(false)
    );
    let switched = drained.activate_workspace("workspace-1").unwrap();
    assert!(
        switched
            .active_tab_id
            .and_then(|id| switched.tabs.iter().find(|tab| tab.id == id))
            .map(|tab| !tab.panel)
            .unwrap_or(false)
    );
}

#[test]
fn move_tab_reorders_panels_and_survives_restart() {
    let mut state = BrowserState::default();
    let active = state
        .create_tab("workspace-1", "https://example.com/start")
        .unwrap()
        .active_tab_id
        .unwrap();
    for url in [
        "https://a.example",
        "https://b.example",
        "https://c.example",
    ] {
        state.create_panel_tab("workspace-1", url, false).unwrap();
    }
    let first = state
        .snapshot()
        .tabs
        .iter()
        .find(|tab| tab.panel)
        .unwrap()
        .id
        .clone();
    // A panel dropped at the end of the section is a post-removal index,
    // exactly like the ordinary tab drop the sidebar already issues.
    let moved = state.move_tab(&first, 3).unwrap();
    let urls: Vec<_> = moved
        .tabs
        .iter()
        .filter(|tab| tab.panel)
        .map(|tab| tab.url.as_str())
        .collect();
    assert_eq!(
        urls,
        [
            "https://b.example",
            "https://c.example",
            "https://a.example"
        ]
    );
    // Reordering a panel leaves the working set alone.
    assert_eq!(moved.active_tab_id, Some(active));
    // The reordered panel list is what a restart restores.
    let saved = serde_json::to_value(state.snapshot()).unwrap();
    let mut restored_state = BrowserState::default();
    restored_state.restore(&saved.to_string()).unwrap();
    let restored_snapshot = restored_state.snapshot();
    let restored: Vec<_> = restored_snapshot
        .tabs
        .iter()
        .filter(|tab| tab.panel)
        .map(|tab| tab.url.as_str())
        .collect();
    assert_eq!(
        restored,
        [
            "https://b.example",
            "https://c.example",
            "https://a.example"
        ]
    );
}

#[test]
fn restore_repairs_active_pointers_that_target_panels() {
    let mut state = BrowserState::default();
    let id = state
        .create_tab("workspace-1", "https://example.com/start")
        .unwrap()
        .active_tab_id
        .unwrap();
    let mut foreign = serde_json::to_value(state.snapshot()).unwrap();
    foreign["tabs"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .for_each(|tab| {
            tab.as_object_mut()
                .unwrap()
                .insert("panel".into(), true.into());
        });
    let mut foreign_state = BrowserState::default();
    foreign_state.restore(&foreign.to_string()).unwrap();
    let restored = foreign_state.snapshot();
    let tab = restored.tabs.iter().find(|tab| tab.id == id).unwrap();
    assert!(tab.panel);
    // Panels never hold the active pointers; the controller seeds fresh
    // content when the restored active id is absent.
    assert_eq!(restored.active_tab_id, None);
    assert_eq!(restored.workspaces[0].last_active_tab_id, None);
    // Validation would reject the pointer outright without the repair.
    assert!(foreign_state.restore(&foreign.to_string()).is_ok());
}
