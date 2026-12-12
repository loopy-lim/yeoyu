[Docs](README.md) / Development · [한국어](development.ko.md)

# Run Yeoyu from source

You'll install a debug APK on an `arm64-v8a` device and connect it to Metro. To try Yeoyu without building it, download a [test APK](https://github.com/loopy-lim/yeoyu/releases).

[Check your changes](#check-your-changes) · [Build profiles and signing](#build-profiles-and-signing) · [Move debug data](#move-debug-data)

## 1. Set up the tools

| Task | Tools |
| --- | --- |
| App and development server | Git, Node.js 26.11.1, Bun 1.4.3 |
| Browser state and bindings | rustup, Rust 1.99.0, `cargo-ndk` 4.1.2 |
| Android build | JDK 17 or newer, Android SDK 37.1, Build Tools 37.0.0, NDK 27.1.12297006 |
| Installation and checks | `adb`, Python 3 |

Point `JAVA_HOME` at your JDK and `ANDROID_HOME` at your Android SDK. The [build script](../scripts/build-android.sh) defaults to macOS paths. Run the commands below from the repository root.

```sh
rustup component add rustfmt clippy
rustup target add aarch64-linux-android
cargo install cargo-ndk --version 4.1.2 --locked
./scripts/bootstrap.sh
```

The [bootstrap script](../scripts/bootstrap.sh) checks out a pinned commit in `.deps/unikit-bridge`, installs dependencies, generates bindings, and checks them. It stops rather than overwriting a different revision. If that happens, inspect local changes with `git -C .deps/unikit-bridge status -sb` first.

## 2. Build the APK and start Metro

```sh
./scripts/build-android.sh Debug
bun start
```

Look for `dist/yeoyu-debug.apk` after the build. Leave Metro running and open another terminal.

## 3. Open the app on a device

Allow USB debugging and run `adb devices`. Replace `DEVICE_ID` with the serial of a target listed as `device`.

```sh
adb -s DEVICE_ID reverse tcp:8081 tcp:8081
adb -s DEVICE_ID install -r dist/yeoyu-debug.apk
adb -s DEVICE_ID shell am start -n ll3.kr.yeoyu/com.workspacebrowser.MainActivity
```

Open a new tab and enter an address. If the app can't reach the development server, check that Metro is running and that you reversed port 8081 for the same device.

> [!IMPORTANT]
> If signatures don't match, don't uninstall the existing app or run `pm clear`. Both delete tabs and settings. Use the `Acceptance` build below to test alongside the installed app.

## Check your changes

```sh
./scripts/check.sh
```

The [check script](../scripts/check.sh) runs Rust formatting, tests and Clippy, Bun tests, Python layout and test helper checks, contrast checks, CSS compilation, TypeScript checks, and a generated code comparison.

For Android code or native behavior changes, also run the unit tests:

```sh
android/gradlew -p android :app:testDebugUnitTest \
  --no-daemon -PreactNativeArchitectures=arm64-v8a
```

This command doesn't install the app. When [contributing](../CONTRIBUTING.md), include a test for the behavior you changed and report device and account checks separately.

## Build profiles and signing

Pass one name to `./scripts/build-android.sh`. The script copies the APK into `dist/`.

| Name | Default application ID | Use |
| --- | --- | --- |
| `Debug` | `ll3.kr.yeoyu` | Develop with Metro. |
| `LocalRelease` | `ll3.kr.yeoyu` | Test an optimized build with the local debug key. |
| `Acceptance` | `ll3.kr.yeoyu.acceptance` | Test with app data separate from your regular installation. |
| `Release` | `ll3.kr.yeoyu` | Sign a distribution candidate with a separate key and a higher version code. |

The first three profiles use the local Android debug key. Setting `YEORYU_ACCEPTANCE_PROFILE` appends `.<profile>` to the `Acceptance` application ID.

`Release` requires these environment variables:

- Keystore: `YEORYU_STORE_FILE`, `YEORYU_STORE_PASSWORD`
- Signing key: `YEORYU_KEY_ALIAS`, `YEORYU_KEY_PASSWORD`
- Version: `YEORYU_VERSION_CODE`, `YEORYU_PREVIOUS_VERSION_CODE`, `YEORYU_VERSION_NAME`

The [validator](../scripts/validate-release.ts) rejects missing values, version codes that don't increase, and debug certificates. Never commit signing files or values. Before distribution, verify the certificate, version, hash, install and migration behavior, and distribution channel separately.

## Move debug data

Prefer a [work archive](data.md). To test a package migration between two `Debug` apps, you can copy `files`, `shared_prefs`, and `databases` with `run-as`. This won't work with `Acceptance` or `Release`.

Launch the target app once and back up its data first. Replace `OLD_PKG` and `NEW_PKG` with the source and target application IDs. Restoring can overwrite existing files. Keep the sensitive `old.tar` file outside the repository.

```sh
python3 scripts/migrate-app-data.py dump -s DEVICE_ID --from OLD_PKG -o ../old.tar
python3 scripts/migrate-app-data.py restore -s DEVICE_ID --to NEW_PKG -i ../old.tar
```

**Next:** [Follow a tab through the code](architecture.md)
