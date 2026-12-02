#!/bin/sh
set -eu
cd "$SRCROOT/.."
export PATH="${CARGO_HOME:-$HOME/.cargo}/bin:$PATH"
export CARGO_TARGET_DIR="$PROJECT_TEMP_DIR/yeoyu-rust"
set --
for arch in $ARCHS; do
  case "$PLATFORM_NAME:$arch" in
    iphoneos:arm64) target=aarch64-apple-ios ;;
    iphonesimulator:arm64) target=aarch64-apple-ios-sim ;;
    iphonesimulator:x86_64) target=x86_64-apple-ios ;;
    *) echo "Unsupported iPad build: $PLATFORM_NAME/$arch" >&2; exit 1 ;;
  esac
  cargo build --manifest-path native/Cargo.toml --locked --release --lib --target "$target"
  set -- "$@" "$CARGO_TARGET_DIR/$target/release/libyeoyu_core.a"
done
xcrun lipo -create "$@" -output "$BUILT_PRODUCTS_DIR/libyeoyu_core.a"
