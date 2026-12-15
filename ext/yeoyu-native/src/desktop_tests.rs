use super::destination;
use yeoyu_core::domain::BrowserState;

#[test]
fn firefox_profile_follows_the_active_space_for_a_favorite() {
    let mut state = BrowserState::default();
    let first = state
        .create_tab("workspace-1", "https://example.org/")
        .unwrap();
    let id = first.active_tab_id.as_deref().unwrap();
    let (profile, page) = destination(&first, id, "page").unwrap();
    assert_eq!(page, "https://example.org/");
    state.set_tab_favorite(id, true).unwrap();
    let next = state.create_workspace("Research").unwrap();
    let (second, addons) = destination(&next, id, "addons").unwrap();
    assert_ne!(profile, second);
    assert_eq!(addons, "about:addons");
    let back = state.activate_workspace("workspace-1").unwrap();
    assert_eq!(destination(&back, id, "translations").unwrap().0, profile);
}

#[test]
fn firefox_rejects_private_tabs_bad_addresses_and_profile_paths() {
    let mut state = BrowserState::default();
    let private = state
        .create_private_tab("workspace-1", "https://example.org/")
        .unwrap();
    for action in ["page", "addons", "translations"] {
        assert!(destination(&private, private.active_tab_id.as_deref().unwrap(), action).is_err());
    }
    for url in [
        "file:///tmp/secret",
        "https://name:pass@example.org/",
        "-profile",
        "about:config",
    ] {
        let snapshot = state.create_tab("workspace-1", url).unwrap();
        assert!(
            destination(
                &snapshot,
                snapshot.active_tab_id.as_deref().unwrap(),
                "page"
            )
            .is_err()
        );
    }
    let mut invalid = state
        .create_tab("workspace-1", "https://example.org/")
        .unwrap();
    invalid.workspaces[0].context_key = "../another-profile".into();
    assert!(destination(&invalid, invalid.active_tab_id.as_deref().unwrap(), "page").is_err());
}
