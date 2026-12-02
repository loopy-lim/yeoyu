# iPad · Zen tablet layout

The iPad target uses the same React Native sidebar, Spaces, Favorites, pins, command palette, split layouts and Rust workspace as Android. Web pages use `WKWebView` with desktop content mode. No Safari extension or Firefox account is needed. Android data does not transfer automatically.

iPadOS 17 or later is required. At 600 pt or wider, the window keeps the tablet chrome in portrait and landscape. A narrower Split View or Stage Manager window uses the compact layout. Long-press a link to preview it or open it beside the current page. With a keyboard, try `⌘L` for the address, `⌘T` for quick open, `⌘S` for the sidebar, and `Ctrl+Alt+W` for the toolbar.

## Run on a Mac

Install Xcode with an iOS simulator runtime, CocoaPods, XcodeGen, and the Node, Bun and Rust versions pinned at the repository root. JDK, Android SDK and cargo-ndk are not used by the iPad build.

```sh
rustup target add aarch64-apple-ios aarch64-apple-ios-sim x86_64-apple-ios
./scripts/bootstrap.sh
./scripts/prepare-ios.sh
open ios/Yeoyu.xcworkspace
```

Choose the **Yeoyu** scheme and an **iPad** destination. Start Metro with `bun start` for Debug. Release bundles the JS and runs without Metro. For a physical iPad, choose your signing team in **Signing & Capabilities**, adjust the bundle identifier if necessary, then Run. No signed IPA or TestFlight build is provided. `ios/project.yml` defines the generated Xcode project; re-run `prepare-ios.sh` after changing it.

## Verify

On a disposable simulator, run `python3 scripts/browser-fixture-server.py --port 8765` from the repository root. In Xcode, use **Product → Test**. `YeoyuUITests` opens a local page, splits a link, rotates and relaunches the browser. `WebSessionTests` also checks Space store identities and that a cookie from a closed private session cannot be read from a regular or newly opened private tab. The `iPad simulator` workflow runs both suites with Release JS; a Metro bundle alone does not validate the native app.

To check isolation manually, visit `http://127.0.0.1:8765/space-login.html`, tap **Set fixture cookie**, then open that URL in another Space and in a private tab. Both should show `cookie-absent`; the original Space should still show `cookie-present`. Close all private tabs, reopen one and repeat. The ordinary tab list persists on relaunch; private tabs do not.

### What the simulator run established

On an 11-inch iPad Pro (M5) simulator running iPadOS 26.4.1, the Release build opened a fixture link in a second pane, kept both pages visible after rotation and restored the destination tab after relaunch. The split layout itself did not return on relaunch. The cookie test read the private cookie before closing its last tab, confirmed it was absent from a newly opened private tab and kept a regular control cookie in its original Space only. Find and zoom worked from the menus; the run did not confirm `⌘F` or `⌘=`.

### Before uploading to TestFlight

- Run both test suites on the release commit. Check an iPadOS 17 device or simulator, and test an actual iPad with a hardware keyboard. Include multitasking below 600 pt, link actions and private-tab closure.
- Set the distribution team, registered bundle ID, marketing version and unused build number in the XcodeGen configuration for the release. Regenerate the project; do not commit signing certificates or profiles.
- Review the app privacy disclosures and required-reason API declarations for the app and its bundled dependencies. Document why browsing needs `NSAllowsArbitraryLoadsInWebContent` for App Review.
- In Xcode, select a generic iOS device and archive the Release build for the **Yeoyu** scheme. Validate the signed archive in Organizer before uploading it to the matching App Store Connect record. A simulator `.app` cannot be uploaded.

## Engine differences

Gecko extensions, Firefox Sync, Gecko translation/reader mode, Android download management, portable file import/export, detached app windows and the Android PiP controller are not ported. Glance opens from the long-press menu; Alt-click and automatic previews for outbound links from pins or Favorites are Android-only. WebKit popup links currently reuse the originating tab. This is a source target, not a device-tested release.
