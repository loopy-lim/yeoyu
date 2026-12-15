[Docs](README.md) / Architecture · [한국어](architecture.ko.md)

# Follow a tab through the code

Yeoyu separates **tab identity**, **the running page**, and **its position on screen**. Removing a pane does not have to close the page.

| Owner | State |
| --- | --- |
| [Rust domain](../native/src/domain.rs) | Tab ID, Space, address, pin status and saved groups |
| [Android session registry](../android/app/src/main/java/dev/browser/GeckoSessionRegistry.kt) | `GeckoSession` associated with the tab ID |
| [NSH shell](../src/nsh/YeoyuApp.tsx) | Current split, focus, previews and dialogs |

## When you open a new tab

1. [App.tsx](../App.tsx) reads host parameters to choose the main shell or a [secondary window](../src/nsh/components/YeoyuWindow.tsx). Each Activity owns an `NshView`.
2. The shell calls `createTab` on [BrowserController](../src/app/lib/BrowserController.ts). The default Space is the current one. Callers must request private mode explicitly.
3. The controller serializes changes. The [command adapter](../src/shared/core/commands.ts) routes `tabCreate` to Rust's [`tab_create`](../native/src/lib.rs). Rust validates the change and returns a new snapshot.
4. The controller coordinates storage and session updates. The [host bridge](../android/app/src/main/java/dev/browser/NshHostBridge.kt) handles Android requests. [BrowserSurface](../src/shared/platform/component/NshBrowserSurface.tsx) displays the page by tab ID.

## Splits and previews

A link inherits privacy from its source tab ID. The [pane policy](../src/nsh/panes.ts) excludes mixed privacy modes, panels and repeated IDs. Closing a preview returns to the source tab.

NSH signals hold the current layout. Saving a group stores the titles and addresses of two to four non-private tabs, orientation and divider ratios in a `SplitGroup` belonging to a Space. [Restoring a group](../src/domains/workspaces/lib/savedSplit.ts) opens a new tab for each pane and applies the layout to the new IDs. It does not restore the original sessions.

## Storage and recovery

The controller quarantines corrupt snapshots and checks the last known good copy. Private tabs stay out of saved snapshots and history. The [archive importer](../native/src/archive.rs) validates size and content and allocates fresh IDs. See [what the file includes](data.md).

## Editing and testing

- The UI and its state live in `src/nsh/components/` and `src/nsh/hooks/`. Policies live in `src/domains/` and shared contracts in `src/shared/`. `@/` resolves to `src/`.
- [ThemeScope](../src/nsh/ui/theme.tsx) applies per-window colors and sizes. See [nsh-theme.json](../nsh-theme.json) for base tokens.
- Run `nsh check` for types and native modules, `nsh test nsh-tests/app.test.tsx` for UI behavior and `sh scripts/check.sh` for the full host suite. Headless tests do not exercise live GeckoView sessions, Android window switching or upgrades from prior installations.

[Development setup](development.md) · [Swipe rules](swipe-gestures-policy.md)
