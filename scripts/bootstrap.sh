#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
# This Git-ignored dependency layout matches Cargo, Bun and generated native paths.
UNIKIT_SOURCE=.deps/unikit-bridge
UNIKIT_REV=ce5e722037496aaa10a9f8205b80c305c5bf8957
if [ ! -d "$UNIKIT_SOURCE/.git" ]; then
 mkdir -p .deps
 git clone https://github.com/loopy-lim/unikit-bridge.git "$UNIKIT_SOURCE"
 git -C "$UNIKIT_SOURCE" checkout --detach "$UNIKIT_REV"
fi
if [ "$(git -C "$UNIKIT_SOURCE" rev-parse HEAD)" != "$UNIKIT_REV" ]; then
 echo "Expected Unikit Bridge $UNIKIT_REV at $UNIKIT_SOURCE; refusing to alter an existing checkout." >&2
 exit 1
fi
bun install --cwd "$UNIKIT_SOURCE" --frozen-lockfile
bun run --cwd "$UNIKIT_SOURCE" build
bun install --frozen-lockfile
bun run codegen
bun run codegen --check
