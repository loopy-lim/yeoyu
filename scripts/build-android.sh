#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
export JAVA_HOME="${JAVA_HOME:-/Applications/Android Studio.app/Contents/jbr/Contents/Home}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
export ANDROID_USER_HOME="${ANDROID_USER_HOME:-$HOME/.android}"
export GRADLE_USER_HOME="${GRADLE_USER_HOME:-$HOME/.gradle}"

PROFILE="${1:-Debug}"
ARTIFACT_NAME="$(printf '%s' "$PROFILE" | tr '[:upper:]' '[:lower:]')"
case "$PROFILE" in
 Debug) RUST_PROFILE=debug ;;
 LocalRelease)
  export YEORYU_LOCAL_RELEASE=1
  PROFILE=Release
  ARTIFACT_NAME=local-release
  RUST_PROFILE=release
  bun scripts/validate-release.ts local
  ;;
 Acceptance)
  export YEORYU_LOCAL_RELEASE=1
  ARTIFACT_NAME=acceptance
  RUST_PROFILE=release
  bun scripts/validate-release.ts local
  ;;
 Release)
  export YEORYU_LOCAL_RELEASE=0
  RUST_PROFILE=release
  bun scripts/validate-release.ts distribution
  ;;
 *) echo 'Usage: build-android.sh Debug|LocalRelease|Acceptance|Release'; exit 2 ;;
esac

bash scripts/fetch-nsh-android.sh
bash scripts/build-rust-android.sh "$RUST_PROFILE"
nsh build App.tsx --release --out android/app/src/main/assets/nsh

android/gradlew -p android ":app:assemble$PROFILE" --no-daemon -PreactNativeArchitectures="${BROWSER_ARCHS:-arm64-v8a}"

mkdir -p dist
case "$PROFILE" in
 Debug) ARTIFACT_PROFILE=debug ;;
 Acceptance) ARTIFACT_PROFILE=acceptance ;;
 *) ARTIFACT_PROFILE=release ;;
esac
cp "android/app/build/outputs/apk/$ARTIFACT_PROFILE/app-$ARTIFACT_PROFILE.apk" "dist/yeoyu-$ARTIFACT_NAME.apk"
echo "Built dist/yeoyu-$ARTIFACT_NAME.apk"
