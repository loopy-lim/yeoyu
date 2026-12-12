#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
SDK_DIR="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}}"
NDK_DIR="${ANDROID_NDK_HOME:-}"

if [[ -z "$NDK_DIR" ]]; then
  for candidate in "$SDK_DIR/ndk/27.1.12297006" "$SDK_DIR/ndk/"*; do
    if [[ -d "$candidate/toolchains/llvm/prebuilt" ]]; then
      NDK_DIR="$candidate"
      break
    fi
  done
fi

if [[ -z "$NDK_DIR" || ! -d "$NDK_DIR" ]]; then
  echo "Android NDK not found under $SDK_DIR/ndk" >&2
  exit 1
fi

HOST_TAG="$(ls "$NDK_DIR/toolchains/llvm/prebuilt" | head -n 1)"
NDK_BIN="$NDK_DIR/toolchains/llvm/prebuilt/$HOST_TAG/bin"

PROFILE="${1:-release}"
CARGO_FLAGS=(--manifest-path "$ROOT_DIR/native/Cargo.toml" --target aarch64-linux-android --lib)
TARGET_SUBDIR="debug"
if [[ "$PROFILE" == "release" ]]; then
  CARGO_FLAGS+=(--release)
  TARGET_SUBDIR="release"
fi

CARGO_TARGET_AARCH64_LINUX_ANDROID_LINKER="$NDK_BIN/aarch64-linux-android26-clang" \
CC_aarch64_linux_android="$NDK_BIN/aarch64-linux-android26-clang" \
AR_aarch64_linux_android="$NDK_BIN/llvm-ar" \
cargo build "${CARGO_FLAGS[@]}"

OUT_DIR="$ROOT_DIR/android/app/src/main/jniLibs/arm64-v8a"
mkdir -p "$OUT_DIR"
cp "$ROOT_DIR/target/aarch64-linux-android/$TARGET_SUBDIR/libyeoyu_core.so" "$OUT_DIR/libyeoyu_core.so"
echo "Copied $OUT_DIR/libyeoyu_core.so ($(du -h "$OUT_DIR/libyeoyu_core.so" | awk '{print $1}'))"
