[Docs](README.md) / Development · [한국어](development.ko.md)

# Run Yeoyu from source

You'll build an `arm64-v8a` APK that embeds NSH 0.9.0 (`NshView`), GeckoView, and the Rust `yeoyu-core` JNI library, and install it on a device or emulator. To try Yeoyu without building it, download a [test APK](https://github.com/loopy-lim/yeoyu/releases).

[Check your changes](#check-your-changes) · [Build profiles and signing](#build-profiles-and-signing) · [Move debug data](#move-debug-data)

## 1. Set up the tools

| Task | Tools |
| --- | --- |
| NSH CLI and TSX bundle | NSH 0.9.0 (`nsh`), Bun 1.4.3, Node.js 26.11.1 |
| Browser core and `nshm` | rustup, Rust 1.100.1 (`rust-toolchain.toml`, includes `aarch64-linux-android`, `rustfmt`, `clippy`) |
| Android build | JDK 17 or newer, Android SDK 37.1, Build Tools 37.0.0, NDK 27.1.12297006 |
| Installation and checks | `adb`, Python 3 |

Point `JAVA_HOME` at your JDK and `ANDROID_HOME` at your Android SDK. Run the commands below from the repository root.

```sh
NSH_VERSION=v0.9.0 curl -fsSL https://github.com/longbridge/nsh/releases/download/v0.9.0/install.sh | sh
./scripts/bootstrap.sh
```

[bootstrap.sh](../scripts/bootstrap.sh) installs JS dependencies, downloads the SHA-256-verified NSH 0.9.0 Android embed AARs into `.deps/nsh-embed-android/`, and runs `nsh check`. `.cargo/config.toml` configures 16 KB ELF page alignment (`-Wl,-z,max-page-size=16384`) for 64-bit Android builds automatically.

## 2. Build the APK

```sh
./scripts/build-android.sh Debug
```

This compiles `libyeoyu_core.so` via `scripts/build-rust-android.sh` (verifying 16 KB ELF alignment), compiles the NSH QuickJS bytecode bundle into `android/app/src/main/assets/nsh/`, and writes `dist/yeoyu-debug.apk`.

For live TSX iteration with hot reload against `nsh-dev.aar`, run `nsh dev App.tsx` and forward port `8790` (`adb reverse tcp:8790 tcp:8790`).

## 3. Open the app on a device

Allow USB debugging and run `adb devices`. Replace `DEVICE_ID` with the serial of a target listed as `device`.

```sh
adb -s DEVICE_ID install -r dist/yeoyu-debug.apk
adb -s DEVICE_ID shell am start -n ll3.kr.yeoyu/com.workspacebrowser.MainActivity
```

> [!IMPORTANT]
> If signatures don't match, don't uninstall the existing app or run `pm clear`. Both delete tabs and settings. Use the `Acceptance` build below to test alongside the installed app.

## Check your changes

```sh
./scripts/check.sh
```

[check.sh](../scripts/check.sh) runs `cargo fmt`/`test`/`clippy` on both `native/` and `ext/yeoyu-native/`, `nsh check`, headless E2E tests (`nsh test nsh-tests/app.test.tsx`), `nsh build --release`, Bun tests, Python checks, and WCAG contrast checks.

For Android code or native behavior changes, also run the unit tests:

```sh
android/gradlew -p android :app:testDebugUnitTest \
  --no-daemon -PreactNativeArchitectures=arm64-v8a
```

## Build profiles and signing

Pass one name to `./scripts/build-android.sh`. The script copies the APK into `dist/`.

| Name | Default application ID | Use |
| --- | --- | --- |
| `Debug` | `ll3.kr.yeoyu` | Debug build linking `nsh-dev.aar`. |
| `LocalRelease` | `ll3.kr.yeoyu` | Optimized release build (`nsh.aar`) signed with the local debug key. |
| `Acceptance` | `ll3.kr.yeoyu.acceptance` | Test with app data separate from your regular installation. |
| `Release` | `ll3.kr.yeoyu` | Sign a distribution candidate with a separate key and a higher version code. |

The first three profiles use the local Android debug key. Setting `YEORYU_ACCEPTANCE_PROFILE` appends `.<profile>` to the `Acceptance` application ID.

`Release` requires these environment variables:

- Keystore: `YEORYU_STORE_FILE`, `YEORYU_STORE_PASSWORD`
- Signing key: `YEORYU_KEY_ALIAS`, `YEORYU_KEY_PASSWORD`
- Version: `YEORYU_VERSION_CODE`, `YEORYU_PREVIOUS_VERSION_CODE`, `YEORYU_VERSION_NAME`

[validate-release.ts](../scripts/validate-release.ts) rejects missing values, version codes that don't increase, and debug certificates. Never commit signing files or values.

## Move debug data

Prefer a [work archive](data.md). To test a package migration between two `Debug` apps, you can copy `files`, `shared_prefs`, and `databases` with `run-as`. This won't work with `Acceptance` or `Release`.

```sh
python3 scripts/migrate-app-data.py dump -s DEVICE_ID --from OLD_PKG -o ../old.tar
python3 scripts/migrate-app-data.py restore -s DEVICE_ID --to NEW_PKG -i ../old.tar
```

**Next:** [Follow a tab through the code](architecture.md)
