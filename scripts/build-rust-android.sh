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
TARGET_SUBDIR="debug"
EXTRA_CARGO_FLAGS=()
if [[ "$PROFILE" == "release" ]]; then
  EXTRA_CARGO_FLAGS+=(--release)
  TARGET_SUBDIR="release"
fi
if [[ "${CARGO_LOCKED:-0}" == "1" || "${CI:-}" == "true" ]]; then
  EXTRA_CARGO_FLAGS+=(--locked)
fi

ARCHS_CSV="${BROWSER_ARCHS:-arm64-v8a}"
IFS=',' read -r -a ARCHS <<< "$ARCHS_CSV"

for abi in "${ARCHS[@]}"; do
  abi="$(printf '%s' "$abi" | tr -d '[:space:]')"
  case "$abi" in
    arm64-v8a)
      rust_target="aarch64-linux-android"
      clang_prefix="aarch64-linux-android26"
      env_suffix="AARCH64_LINUX_ANDROID"
      cc_suffix="aarch64_linux_android"
      check_16k=1
      ;;
    armeabi-v7a)
      rust_target="armv7-linux-androideabi"
      clang_prefix="armv7a-linux-androideabi26"
      env_suffix="ARMV7_LINUX_ANDROIDEABI"
      cc_suffix="armv7_linux_androideabi"
      check_16k=0
      ;;
    x86_64)
      rust_target="x86_64-linux-android"
      clang_prefix="x86_64-linux-android26"
      env_suffix="X86_64_LINUX_ANDROID"
      cc_suffix="x86_64_linux_android"
      check_16k=1
      ;;
    *)
      echo "Unsupported Android ABI: $abi" >&2
      exit 2
      ;;
  esac

  linker="$NDK_BIN/${clang_prefix}-clang"
  env \
    "CARGO_TARGET_${env_suffix}_LINKER=$linker" \
    "CC_${cc_suffix}=$linker" \
    "AR_${cc_suffix}=$NDK_BIN/llvm-ar" \
    cargo build --manifest-path "$ROOT_DIR/native/Cargo.toml" --target "$rust_target" --lib "${EXTRA_CARGO_FLAGS[@]}"

  so_src="$ROOT_DIR/target/$rust_target/$TARGET_SUBDIR/libyeoyu_core.so"
  out_dir="$ROOT_DIR/android/app/src/main/jniLibs/$abi"
  mkdir -p "$out_dir"
  cp "$so_src" "$out_dir/libyeoyu_core.so"

  if [[ "$check_16k" == "1" && -x "$NDK_BIN/llvm-readelf" ]]; then
    bad_align="$("$NDK_BIN/llvm-readelf" -l "$out_dir/libyeoyu_core.so" | awk '/LOAD/ { align=$NF; if (align != "0x4000" && align != "0x10000") print align }')"
    if [[ -n "$bad_align" ]]; then
      echo "ERROR: $out_dir/libyeoyu_core.so is not 16 KB page aligned (LOAD align: $bad_align)" >&2
      exit 1
    fi
  fi

  echo "Built $out_dir/libyeoyu_core.so ($(du -h "$out_dir/libyeoyu_core.so" | awk '{print $1}'))"
done
