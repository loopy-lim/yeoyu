#!/usr/bin/env bash
set -euo pipefail

NSH_VERSION="${NSH_VERSION:-0.9.0}"
NSH_VERSION="${NSH_VERSION#v}"
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
OUT_DIR="$ROOT_DIR/.deps/nsh-embed-android"
VERSION_FILE="$OUT_DIR/.version"

if [[ -f "$OUT_DIR/nsh.aar" && -f "$OUT_DIR/nsh-dev.aar" && -f "$VERSION_FILE" ]] && [[ "$(cat "$VERSION_FILE")" == "$NSH_VERSION" ]]; then
  echo "nsh-embed-android $NSH_VERSION already present in $OUT_DIR"
  exit 0
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

BASE_URL="https://github.com/longbridge/nsh/releases/download/v${NSH_VERSION}"
curl -fsSL "${BASE_URL}/nsh-embed-android.zip" -o "$TMP_DIR/nsh-embed-android.zip"
curl -fsSL "${BASE_URL}/nsh-embed-android.zip.sha256" -o "$TMP_DIR/nsh-embed-android.zip.sha256"

if command -v sha256sum >/dev/null 2>&1; then
  (cd "$TMP_DIR" && sha256sum -c nsh-embed-android.zip.sha256)
else
  (cd "$TMP_DIR" && shasum -a 256 -c nsh-embed-android.zip.sha256)
fi

rm -rf "$OUT_DIR"
mkdir -p "$OUT_DIR"
unzip -qo "$TMP_DIR/nsh-embed-android.zip" -d "$TMP_DIR/extracted"
cp "$TMP_DIR/extracted/nsh-embed-android/nsh.aar" "$OUT_DIR/nsh.aar"
cp "$TMP_DIR/extracted/nsh-embed-android/nsh-dev.aar" "$OUT_DIR/nsh-dev.aar"
printf '%s\n' "$NSH_VERSION" > "$VERSION_FILE"
echo "Installed nsh-embed-android $NSH_VERSION into $OUT_DIR"
