#!/usr/bin/env bash
# Fork: the app in WSL's Ubuntu, as root (run.ps1 calls it there): what Docker needs
# and Ubuntu's WSL image leaves out, then run.sh, the same as on Linux.
#
#   bash scripts/windows/in-wsl.sh [run.sh's arguments]
set -euo pipefail

APP="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

if ! command -v iptables >/dev/null || ! command -v nft >/dev/null; then
    dpkg --install "$APP"/data/installers/docker/windows/ubuntu-packages/*.deb
fi
exec bash "$APP/run.sh" "$@"
