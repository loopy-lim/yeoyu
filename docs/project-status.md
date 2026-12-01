[한국어](project-status.ko.md)

# Project status

This document describes the current public source. It deliberately avoids promoting an old APK, device capture, or partial endurance run into current acceptance.

## Implemented

- Workspace/Space model with ordinary tabs, cross-Space Favorites, per-Space pinned tabs, folders, bookmarks, history, and editable shortcuts.
- Expanded and collapsed tablet chrome, quick open, command palette, context menus, and horizontal/vertical split views.
- Uniwind/Tailwind UI with shared CVA variants, `cn` class merging, and root-scoped themes for independent window/Space colors.
- Keyboard-aware address overlays, reliable quick-open focus and suggestion selection, and bounded find/settings controls on narrow windows.
- GeckoView session registry with navigation, popup, permission, file, download, external-link, media, and Android PiP integration.
- Rust-owned revisioned snapshots with validation, corruption quarantine, ordered persistence, and import preparation/commit separation.
- Private tabs with private Gecko sessions, non-persistent history/permissions, local favicon placeholders, and explicit persistence warnings.
- Bookmark HTML and bounded work-archive import/export with preview, fresh IDs, and excluded credentials/private state.
- Site settings, tracking-protection controls, site-data removal, tab protection, and conservative memory-pressure policy.
- Korean/English app UI, adaptive settings, device-permission preparation, remembered site decisions, and muted-allow/audible-block autoplay defaults.
- Same-document suppression of dismissed permission requests and reuse of successfully saved decisions for queued requests.
- Android separate windows, share input, background media controls, download recovery, and live-runtime web notifications.
- Shared React-host lifecycle coordination for simultaneously resumed windows, stable window/tab bindings, and owner-scoped permissions and file-picker results.
- Compatible Mozilla extension search/install, toolbar actions, permission review/revocation, and extension-page controls.
- Startup no longer restarts the packaged extensions, and a session's first document loads only after both have settled. This removes the `EventDispatcher.shutdownNative` crash that killed the process when a port queued during an extension restart was replayed.
- Nameable saved split groups that survive restarts (orientation/ratio restore), tab rename (released on navigation to a different URL), and tab multi-select with batch close and move-to-Space.
- History → Recently closed tabs lists the last 12 ordinary web tabs by Space. Their URLs and titles stay on the device. Private tabs, pinned tabs, favorites, web panels, and page input are not included.
- Secure DNS settings (auto/off/custom HTTPS resolver) and page capture to PDF via the Android share sheet.
- Reload affordances that switch to stop while loading (sidebar, compact toolbar, secondary windows), content-menu link/image downloads with open-in-new-private-tab, and sidebar-menu access to find-in-page, page-link sharing, the download list, and per-site desktop mode.
- New tab dashboard with a clock, a background tinted with the theme accent, and an editable pinned-site shortcut grid (up to 12). Quick open stays as an overlay above it.
- Sidebar web panels: created from the sidebar "+" menu with "Add current site as a panel", opened in a panel view with a navigation row and web surface, and restored after restart (sidebar width 200 to 320dp). Panels stay out of active-tab switching, split pane rotation, Favorite and pinned roles, and tab sync upload, and the list reorders through long-press drag.
- Firefox account sync: two-way bookmarks, publishing this device's open tabs, receiving tabs and Zen Browser Spaces (receive-only) from Firefox-based browsers, and receiving account history (newest 100 modified records). Received history shows in the "From Other Devices" section of the history dialog (latest 20), quick open lists other devices' latest tabs (5 per device), and local history is never uploaded.

## Reproducible repository gates

The public source provides:

- `./scripts/check.sh` for Rust, Bun, Python, contrast, TypeScript, and generated-code checks.
- Android JUnit coverage for native policies.
- Android CI publishes a separate-slot Acceptance APK with its source revision and checksum.
- Distribution builds require a [physical tablet report](tablet-acceptance.ko.md) for that exact Acceptance APK.

These gates establish source and build behavior. They do not, by themselves, establish a safe daily-driver browser, public-release signing, store distribution, or universal website compatibility.

## Current limitations

- Android landscape tablets are the only runnable target; the iOS directory exposes an interface but no application.
- Distribution artifacts and their exact scope are listed in [GitHub Releases](https://github.com/loopy-lim/yeoyu/releases). There is no supported automatic update channel.
- Sync covers bookmarks and open tabs (both directions), receive-only Zen Spaces, and receive-only history (newest 100 modified records); history upload and Spaces upload are not implemented. Isolated account profiles and automatic tab archiving are not implemented.
- The mini player and Android PiP move the full browser surface/session; they do not extract a service-independent video overlay.
- Automatic memory release stays conservative when the app cannot prove that page state is safely restorable. No general memory-saving claim is made.
- Passkeys, autofill, OAuth, DRM media, accessibility, downloads under process death, and provider-specific behavior require dedicated device/account validation.
- Automated accessibility and layout checks do not establish manual TalkBack speech/gesture acceptance or long-duration device reliability. Device acceptance must identify the exact source and APK being exercised.
- Engine upgrades require fresh compilation, session restoration, permission, media, surface, and device checks.
- The packaged-extension restart fix is confirmed by unit tests and x86_64 emulator release runs only. Physical-device confirmation, and the path where Gecko restarts an extension on its own, remain device acceptance items.

## Evidence policy

Public documentation records stable behavior and reproducible commands. Raw device XML, browsing history, local paths, device identifiers, signing information, and session-specific logs are intentionally excluded. When reporting a change, keep these levels separate:

1. Source review
2. Unit and integration tests
3. APK assembly
4. Emulator or physical-device behavior
5. Long-duration acceptance
6. Signed public distribution

A pass at one level is not evidence for a later level.

## Near-term roadmap

- Keep version, source, certificate and checksum records for every distributed APK.
- Add trustworthy safe-restoration signals before making tab release more aggressive.
- Expand accessibility and real-provider acceptance with isolated test accounts.
- Measure input readiness, frame timing, memory, and energy on matched devices.
- Re-run compatibility and durability gates whenever GeckoView changes.
