#!/bin/sh
set -eu
cd "$(dirname "$0")/../ios"
command -v xcodebuild >/dev/null && command -v xcodegen >/dev/null && command -v pod >/dev/null || {
  echo 'Install Xcode, XcodeGen and CocoaPods on macOS first.' >&2; exit 1;
}
xcodegen generate
pod install
