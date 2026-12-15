[Docs](README.md) / Feature support · [한국어](project-status.ko.md)

# Feature support and limits

Yeoyu runs on **Android 8 or newer** and targets landscape tablets. The `ios/` directory contains an interface, not a runnable app. Yeoyu is experimental, has not had a security audit, and doesn't update automatically.

Check [GitHub Releases](https://github.com/loopy-lim/yeoyu/releases) for the tests performed on a particular APK. This page describes the source on `main`.

## Experimental desktop builds

Run `bun run desktop`. Linux requires GTK4 and WebKitGTK 6.0. Package on the target OS with `bun run package:linux`, `bun run package:macos`, or `bun run package:windows`. Linux testing covered navigation, switching tabs, find, zoom, secondary windows, dragging to split and resize, and restoring the last URL on restart. CI checks packaging and basic window interaction on macOS and Windows.

Desktop uses NSH WebView instead of GeckoView. Only regular tabs in the original Space share persistent website data. Private tabs and other Spaces use isolated, temporary web views. Switching between regular tabs in the same window keeps visited pages mounted. Moving a tab to another window or closing its view can discard temporary logins and back history. Gecko add-ons and Firefox translation do not run inside these views.

**Settings → Extensions** opens installed Firefox in a separate window with a persistent profile for the selected Space. Only regular HTTP(S) page addresses can be sent. Firefox does not inherit Yeoyu cookies. To translate the opened page, choose Translate Page from Firefox’s menu. On Linux we verified that two Spaces saw different cookies, a cookie survived a Firefox restart, and the add-ons and translation settings opened. Profiles remain in `ll3.kr.yeoyu/firefox` under the OS local data directory even after a Space is deleted. Clear their data in Firefox before removing a Space.

**Firefox Sync** uses a separate private login window and the OS credential store (Secret Service on Linux, Keychain on macOS, Credential Manager on Windows). This connects Yeoyu, not the separate Firefox profiles. We tested the Mozilla sign-in screen on Linux and callback validation and cancellation in tests, not a live account sync.

The following sections describe Android.

## Tabs and layout

| Feature | Behavior and limits |
| --- | --- |
| Spaces | Pin tabs or organize them in folders. Select several tabs to close or move them. A custom tab name clears when you navigate to a different address. Opt in to archive inactive tabs after 1, 7 or 30 days. |
| New tab | Keep up to 12 site shortcuts alongside a clock and themed background. Quick Open appears above the dashboard. |
| Split View | Show up to four tabs from the same Space and browsing mode. [Saved groups](learn.md) hold two to four non-private tabs. |
| Web panels | Press and hold a regular web tab in the sidebar and choose **Add current site as a panel**. Panels survive restarts but don't participate in tab switching, split rotation, pins, favorites, or tab uploads. |
| Windows | A regular tab visible in another window appears as a still preview rather than a second live session. |

## Pages and Android

- **Reading:** Press and hold links to preview or split. Find text, request desktop mode per site, or share a PDF. Page translation supports English and Korean and needs an initial model download. You can't translate just a selection.
- **Media:** Muted autoplay is allowed by default. Audible autoplay is blocked. You can control background playback. Picture in picture crops the page to the playing video. If the video bounds are unknown, Yeoyu won't show the entire page instead.
- **External links:** Links from other apps open in Little Arc by default. Choose **Open in space** to keep the tab. To open links directly in regular tabs, turn off **Settings → Browsing and search → Open external links in Little Arc**. This doesn't change link previews inside a page. If settings can’t be read, links wait until the app can read them on your return.
- **Files and notifications:** Download links and images and inspect the download list. Web notifications work while the app is running.
- **Extensions:** Search for compatible Mozilla add-ons, install them, and revoke permissions. Chrome CRX packages aren't supported. Some desktop Firefox APIs aren't available.
- **Privacy:** Adjust site permissions, tracking protection, site data, and secure DNS. See [Data and sync](data.md) for separate logins, private tabs, file transfers, and Firefox account uploads.

## What needs device testing?

[Automated checks](development.md#check-your-changes) and APK builds don't verify the following:

- Passkeys, autofill, OAuth, account sync, and DRM playback with real providers.
- TalkBack speech and gestures, download recovery after process death, and long sessions.
- Physical devices and Gecko restarting an extension on its own after the startup ordering fix. Existing evidence covers unit tests and release builds on an x86_64 emulator.

## How to read a test report

Distinguish source review, automated tests, APK assembly, emulator and physical device runs, extended use, and signed public distribution. Identify the source revision and APK for device results. Keep browsing history, device identifiers, accounts, signing information, and raw diagnostics private.

## Next checks

- Record the version, source, certificate, and checksum for each release. Retest session restore, permissions, media, and page display after GeckoView changes.
- Keep tab release conservative until the app can tell when a page can be restored safely.
- Check accessibility and provider flows with isolated accounts. Measure input readiness, frame timing, memory, and energy under consistent device conditions.
