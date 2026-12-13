#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
cargo fmt --manifest-path native/Cargo.toml -- --check
cargo test --manifest-path native/Cargo.toml
cargo clippy --manifest-path native/Cargo.toml --all-targets -- -D warnings
cargo fmt --manifest-path ext/yeoyu-native/Cargo.toml -- --check
cargo test --manifest-path ext/yeoyu-native/Cargo.toml
cargo clippy --manifest-path ext/yeoyu-native/Cargo.toml --all-targets -- -D warnings
nsh check
nsh test nsh-tests/app.test.tsx
nsh build App.tsx --release --out .nsh/check-out
bun test ./tests
python3 -m unittest discover -s tests -p 'test_*.py'
bun scripts/contrast-check.ts
