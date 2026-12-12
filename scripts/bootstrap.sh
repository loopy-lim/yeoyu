#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
bun install
bash scripts/fetch-nsh-android.sh
nsh check
