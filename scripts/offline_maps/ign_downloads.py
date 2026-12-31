"""Fork: IGN's download service: a dataset's editions of a département (an Atom
listing), and one edition's archive (7z, parts of 4 GB), downloaded (a few parts at
once, resumed, checked against IGN's md5). For its aerial photos (bdortho/) and its
buildings' heights (building_heights.py)."""

from __future__ import annotations

import hashlib
import re
import shlex
import shutil
import subprocess
import sys
import threading
import urllib.parse
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import netsafe

from . import docker

LISTINGS = "https://data.geopf.fr/telechargement/resource"
ATOM = "{http://www.w3.org/2005/Atom}"
GPF = "{https://data.geopf.fr/annexes/ressources/xsd/gpf_dl.xsd}"
# Archive parts downloaded at once (IGN's service sends each one slowly).
PARTS_AT_ONCE = 3
# How often a part is downloaded when it arrives damaged.
TRIES = 2
# 7-Zip extracting, saying only its errors.
SEVEN_ZIP = ["7z", "x", "-y", "-bso0", "-bsp0"]


def listing_of(resource: str) -> str:
    """The listing of the dataset a resource name starts with ("BDORTHO_2-0_...")."""
    return f"{LISTINGS}/{resource.split('_')[0]}"


def entries(url: str) -> list[ET.Element]:
    """Every entry of an Atom listing (it comes in pages); none when IGN has no such
    listing (a 404: netsafe.fetch raises when the connection is lost instead)."""
    found: list[ET.Element] = []
    page = 1
    while True:
        sep = "&" if "?" in url else "?"
        data = netsafe.fetch(f"{url}{sep}page={page}")
        if data is None:
            return found
        feed = ET.fromstring(data)
        batch = feed.findall(f"{ATOM}entry")
        found += batch
        total = int(feed.get(f"{GPF}totalentries") or feed.get("totalentries") or 0)
        if not batch or len(found) >= total:
            return found
        page += 1


def editions(dataset: str, edition: re.Pattern[str], code: str) -> list[str]:
    """A département's editions of a dataset IGN lists (resource names), newest first.
    `edition`: the names wanted, its groups the version (two numbers), the
    département and the date."""
    zone = f"D{code.zfill(3)}"
    found = []
    for entry in entries(f"{LISTINGS}/{dataset}?zone={zone}"):
        title = (entry.findtext(f"{ATOM}title") or "").strip()
        match = edition.match(title)
        if match and match.group(3) == zone[1:]:
            major, minor, _, date = match.groups()
            found.append((date, int(major), int(minor), title))
    return [title for *_, title in sorted(found, reverse=True)]


def first_served(resources: list[str]) -> str | None:
    """The first of these editions whose archive IGN serves, None if none is. IGN can
    list an edition it doesn't serve (Vienne's 2023 photos in November 2026: a 404):
    the one before it is taken."""
    for resource in resources:
        parts, _ = archive_files(resource)
        if parts:
            return resource
    return None


def archive_files(resource: str) -> tuple[list[tuple[str, int]], str | None]:
    """The archive's parts (URL, size), in order, and its md5 list's URL."""
    parts, md5 = [], None
    for entry in entries(f"{listing_of(resource)}/{urllib.parse.quote(resource)}"):
        link = entry.find(f"{ATOM}link")
        if link is None:
            continue
        href = link.get("href", "")
        if href.endswith(".md5"):
            md5 = href
        elif re.search(r"\.7z(\.\d+)?$", href):
            # Its size: gpf_dl:length (IGN's namespace), as the listing gives it.
            size = link.get(f"{GPF}length") or link.get("length") or 0
            parts.append((href, int(size)))
    return sorted(parts), md5


def expected_md5(md5_url: str | None) -> dict[str, str]:
    """IGN's md5 of each part, by file name."""
    if not md5_url:
        return {}
    text = (netsafe.fetch(md5_url) or b"").decode()
    sums = {}
    for line in text.splitlines():
        parts = line.split()
        if len(parts) == 2:
            sums[Path(parts[1]).name] = parts[0]
    return sums


class Progress:
    """The bytes downloaded, all parts together, shown on one line."""

    def __init__(self, done: int, total: int) -> None:
        self.done, self.total = done, total
        self._lock = threading.Lock()

    def add(self, count: int) -> None:
        with self._lock:
            self.done += count
            line = f"\r  {self.done / 1e9:.1f}/{self.total / 1e9:.1f} GB downloaded"
            print(line, end="", file=sys.stderr, flush=True)


def download_archive(
    resource: str, work: Path, limit: netsafe.RateLimit | None = None
) -> Path:
    """The département's archive in `work` (resumed, checked); its first part."""
    parts, md5_url = archive_files(resource)
    if not parts:
        raise RuntimeError(f"No archive in IGN's listing of {resource}.")
    sums = expected_md5(md5_url)
    paths = {url: work / part_name(url) for url, _ in parts}
    already = sum(downloaded_bytes(path) for path in paths.values())
    progress = Progress(already, sum(size for _, size in parts))

    def fetch(url: str) -> None:
        path = paths[url]
        fetch_part(url, path, sums.get(path.name), progress=progress, limit=limit)

    with ThreadPoolExecutor(max_workers=PARTS_AT_ONCE) as pool:
        list(pool.map(fetch, paths))
    print(file=sys.stderr)
    first_url, _ = parts[0]
    return paths[first_url]


def part_name(url: str) -> str:
    return Path(urllib.parse.urlsplit(url).path).name


def downloaded_bytes(path: Path) -> int:
    """How much of a part is there: all of it, or what came before a stop (.part)."""
    unfinished = path.with_name(path.name + ".part")
    for file in (path, unfinished):
        if file.exists():
            return file.stat().st_size
    return 0


def fetch_part(
    url: str,
    path: Path,
    md5: str | None,
    *,
    progress: Progress,
    limit: netsafe.RateLimit | None,
) -> None:
    """One part of the archive, downloaded again if it arrives damaged."""
    for _ in range(TRIES):
        netsafe.fetch_file(url, path, progress=progress.add, limit=limit)
        if not md5 or md5_of(path) == md5:
            return
        path.unlink()
    raise RuntimeError(f"{path.name} arrives damaged (md5): try again later.")


def md5_of(path: Path) -> str:
    digest = hashlib.md5()
    with path.open("rb") as f:
        while chunk := f.read(1 << 24):
            digest.update(chunk)
    return digest.hexdigest()


def unpack_command(archive: str, into: str, wanted: str) -> list[str]:
    """7-Zip extracting the files named so ("*.jp2") from an archive."""
    return [*SEVEN_ZIP, f"-o{into}", archive, wanted, "-r"]


def unpack(first_part: Path, into: Path, wanted: str, gdal_image: str) -> None:
    """The archive's files named so ("*.jp2") into `into`, by this computer's 7-Zip,
    else Docker's."""
    if shutil.which("7z"):
        command = unpack_command(str(first_part), str(into), wanted)
        subprocess.run(command, check=True, stdin=subprocess.DEVNULL)
        return
    in_docker = unpack_command(f"/w/{first_part.name}", f"/w/{into.name}", wanted)
    script = f"apk add -q --no-cache 7zip && {shlex.join(in_docker)}"
    # As root: 7-Zip is installed into the image as it runs.
    folder = first_part.parent
    docker.run(gdal_image, ["sh", "-c", script], folder, as_root=True, downloads=True)


def delete_archive(first_part: Path) -> None:
    """Every part of an archive: X.7z, or X.7z.001 and on."""
    archive = re.escape(first_part.name.removesuffix(".001"))
    for file in first_part.parent.iterdir():
        if re.fullmatch(archive + r"(\.\d+)?", file.name):
            file.unlink()
