#!/usr/bin/env bash
# Fork: compiles the radio losses (losses.cpp) with crc-covlib's P.1812, at a fixed version.
# Run by the backend's Dockerfile, and by hand to test here (needs g++ and git):
#   bash web-backend/src/fork/radio/native/build.sh
set -euo pipefail

COVLIB_REPO="https://github.com/ic-crc/crc-covlib"
COVLIB_COMMIT="62e7b871e28db6aaa93ab2e3864d9f89dd147a68" # 4.6.4, 2026-08-25

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
covlib=$(mktemp -d)
trap 'rm -rf "$covlib"' EXIT

# Only the formulas' source: the whole repository is 300 MB of sample data.
git clone -q --filter=blob:none --no-checkout "$COVLIB_REPO" "$covlib"
git -C "$covlib" sparse-checkout set --no-cone '/src/ITURP_*'
git -C "$covlib" checkout -q "$COVLIB_COMMIT"

g++ -O2 -std=c++17 -shared -fPIC -I"$covlib/src" \
    "$here/losses.cpp" "$covlib"/src/ITURP_*.cpp -o "$here/libradio-losses.so"
