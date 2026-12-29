"""Fork: installers. The app on Windows (run-on-windows.bat): WSL, Windows' own Linux
(Microsoft's offline installer: `wsl --install` downloads it), and the Ubuntu that runs
in it (the image in WSL's own list), where Docker is then installed from Ubuntu's
packages (docker_linux.py), after the few it needs that Ubuntu's image leaves out.
Intel/AMD only, like the app's Docker images."""

from __future__ import annotations

import gzip
import json

import netsafe

from .found import Installer, NotFound, latest_release, release_file_ending

WSL_DISTRIBUTIONS = "https://raw.githubusercontent.com/microsoft/WSL/master/distributions/DistributionInfo.json"
# One of docker_linux.py's distributions, so its Docker packages are here too.
UBUNTU = "26.04"
UBUNTU_ARCHIVE = "http://archive.ubuntu.com/ubuntu"
UBUNTU_INDEX = f"{UBUNTU_ARCHIVE}/dists/resolute/main/binary-amd64/Packages.gz"
# What Docker's packages ask for and Ubuntu's WSL image doesn't have (found with
# `apt-get install --print-uris` on Docker's packages, in that image).
FIREWALL_PACKAGES = (
    "iptables",
    "libip4tc2",
    "libip6tc2",
    "libnetfilter-conntrack3",
    "libnfnetlink0",
    "libnftables1",
    "libnftnl11",
    "nftables",
)


def wsl() -> Installer:
    """WSL's offline installer (Microsoft's GitHub releases)."""
    release = latest_release("microsoft/WSL")
    name, url = release_file_ending(release, ".x64.msi")
    return Installer(
        url, f"docker/windows/{name}", f"WSL {release['tag_name']} for Windows"
    )


def ubuntu() -> Installer:
    """Ubuntu's image for WSL, as WSL's list of distributions gives it."""
    page = netsafe.fetch(WSL_DISTRIBUTIONS)
    if page is None:
        raise NotFound(f"Nothing at {WSL_DISTRIBUTIONS}")
    for version in json.loads(page)["ModernDistributions"]["Ubuntu"]:
        if version["Name"] == f"Ubuntu-{UBUNTU}":
            url = version["Amd64Url"]["Url"]
            name = url.rsplit("/", 1)[1]
            return Installer(
                url, f"docker/windows/{name}", f"Ubuntu {UBUNTU} for WSL (Windows)"
            )
    raise NotFound(f"No Ubuntu {UBUNTU} in {WSL_DISTRIBUTIONS}")


def firewall_packages() -> list[Installer]:
    """FIREWALL_PACKAGES, from Ubuntu's index of its packages."""
    index = netsafe.fetch(UBUNTU_INDEX)
    if index is None:
        raise NotFound(f"Nothing at {UBUNTU_INDEX}")
    files = package_files(gzip.decompress(index).decode())
    missing = [name for name in FIREWALL_PACKAGES if name not in files]
    if missing:
        raise NotFound(f"No {', '.join(missing)} in {UBUNTU_INDEX}")
    return [
        Installer(
            f"{UBUNTU_ARCHIVE}/{files[name]}",
            f"docker/windows/ubuntu-packages/{files[name].rsplit('/', 1)[1]}",
            "What Docker needs in WSL's Ubuntu (Windows)",
        )
        for name in FIREWALL_PACKAGES
    ]


def package_files(index: str) -> dict[str, str]:
    """Each package's file in a Debian index: its paragraphs' Package and Filename."""
    files = {}
    package = ""
    for line in index.splitlines():
        field, _, value = line.partition(": ")
        if field == "Package":
            package = value
        elif field == "Filename":
            files[package] = value
    return files


def all_windows() -> list[Installer]:
    return [wsl(), ubuntu(), *firewall_packages()]
