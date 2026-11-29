#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
# This Git-ignored dependency layout matches Cargo, Bun and generated native paths.
RUSTRA_SOURCE=.deps/rustra-main
# 3fe5b9a6 is d5d3ba87 plus the optional-bool codec fix, published on the yeoyu/pin
# branch; upstream main moved on to the unikit-bridge package layout.
RUSTRA_REV=3fe5b9a6a2d93dca9157143150608994a56fe0f0
if [ ! -d "$RUSTRA_SOURCE/.git" ]; then
 mkdir -p .deps
 git clone https://github.com/loopy-lim/rustra.git "$RUSTRA_SOURCE"
 git -C "$RUSTRA_SOURCE" checkout --detach "$RUSTRA_REV"
fi
if [ "$(git -C "$RUSTRA_SOURCE" rev-parse HEAD)" != "$RUSTRA_REV" ]; then
 echo "Expected Rustra $RUSTRA_REV at $RUSTRA_SOURCE; refusing to alter an existing checkout." >&2
 exit 1
fi
bun install --cwd "$RUSTRA_SOURCE" --frozen-lockfile
bun run --cwd "$RUSTRA_SOURCE/packages/types" build
bun run --cwd "$RUSTRA_SOURCE/packages/react-native" build
bun install --frozen-lockfile
bun run codegen
bun run codegen --check
