use yeoyu_core::domain::BrowserState;

#[test]
fn external_link_replay_after_restore_does_not_open_a_second_tab() {
    let mut browser = BrowserState::default();
    let first = browser
        .open_external("request-one", "https://example.com/a")
        .unwrap();
    let mut restarted = BrowserState::default();
    restarted
        .restore(&serde_json::to_string(&first).unwrap())
        .unwrap();
    let before = restarted.snapshot();
    let replay = restarted
        .open_external("request-one", "https://example.com/a")
        .unwrap();
    assert_eq!(replay, before);
    assert_eq!(replay.tabs.len(), 1);
    let second = restarted
        .open_external("request-two", "https://example.com/a")
        .unwrap();
    assert_eq!(second.tabs.len(), 2);
}

#[test]
fn routed_delivery_activates_destination_atomically_and_replay_preserves_selection() {
    let mut browser = BrowserState::default();
    let first = browser.snapshot().active_workspace_id;
    let other = browser
        .create_workspace("Other")
        .unwrap()
        .active_workspace_id;
    browser.activate_workspace(&first).unwrap();
    let before = browser.snapshot();
    let url = "https://example.com/a";
    assert!(
        browser
            .open_external_in("one", url, Some("missing"))
            .is_err()
    );
    assert!(
        browser
            .open_external_in("one", "https://user@example.com", Some(&other))
            .is_err()
    );
    assert_eq!(browser.snapshot(), before);
    let routed = browser.open_external_in("one", url, Some(&other)).unwrap();
    assert_eq!(routed.active_workspace_id, other);
    assert_eq!(routed.tabs.last().unwrap().workspace_id, other);
    assert_eq!(routed.tabs.len(), before.tabs.len() + 1);
    let selection = browser.activate_workspace(&first).unwrap();
    assert_eq!(
        browser.open_external_in("one", url, Some(&first)).unwrap(),
        selection
    );
}

#[test]
fn failed_external_link_does_not_consume_the_request() {
    let mut browser = BrowserState::default();
    let before = browser.snapshot();
    assert!(
        browser
            .open_external("request-one", "javascript:alert(1)")
            .is_err()
    );
    assert_eq!(browser.snapshot(), before);
    let valid = browser
        .open_external("request-one", "https://example.com/a")
        .unwrap();
    assert_eq!(valid.tabs.len(), 1);
}

#[test]
fn closing_a_delivered_tab_does_not_reopen_it_on_acknowledgement_retry() {
    let mut browser = BrowserState::default();
    let first = browser
        .open_external("request-one", "https://example.com/a")
        .unwrap();
    browser
        .close_tab(first.active_tab_id.as_ref().unwrap())
        .unwrap();
    let before = browser.snapshot();
    assert_eq!(
        browser
            .open_external("request-one", "https://example.com/a")
            .unwrap(),
        before
    );
}
