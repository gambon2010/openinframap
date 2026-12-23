"""IGN's aerial photos: a département's archive (7z, parts of 4 GB), downloaded (a few
parts at once, resumed, checked against IGN's md5) and extracted."""

from __future__ import annotations

import hashlib
import re
import shutil
import subprocess
import sys
import threading
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import netsafe

from .. import docker
from .service import archive_files, expected_md5

# Archive parts downloaded at once (IGN's service sends each one slowly).
PARTS_AT_ONCE = 3
# How often a part is downloaded when it arrives damaged.
TRIES = 2
# What 7-Zip extracts, saying only its errors.
IMAGES = "*.jp2"
SEVEN_ZIP = ["7z", "x", "-y", "-bso0", "-bsp0"]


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


def extracted_images(work: Path, images_dir: Path) -> list[Path]:
    """The images of an extraction that finished; [] while its archive is still there
    (extract deletes it once done: a stop half-way leaves both, the last image cut
    short, and tiles made from them failed on it)."""
    archive_left = any(work.glob("*.7z")) or any(work.glob("*.7z.[0-9]*"))
    if archive_left or not images_dir.exists():
        return []
    return sorted(images_dir.rglob(IMAGES))


def extract(first_part: Path, into: Path, gdal_image: str) -> list[Path]:
    """The JPEG 2000 images of an archive (all its parts), extracted into `into`;
    the archive is deleted then."""
    into.mkdir(exist_ok=True)
    unpack(first_part, into, gdal_image)
    delete_archive(first_part)
    images = sorted(into.rglob(IMAGES))
    if not images:
        raise RuntimeError(f"No JPEG 2000 images in {first_part.name}.")
    return images


def unpack(first_part: Path, into: Path, gdal_image: str) -> None:
    """The archive's images into `into`, by this computer's 7-Zip, else Docker's."""
    if shutil.which("7z"):
        subprocess.run(
            [*SEVEN_ZIP, f"-o{into}", str(first_part), IMAGES, "-r"],
            check=True,
            stdin=subprocess.DEVNULL,
        )
        return
    command = (
        f"apk add -q --no-cache 7zip && {' '.join(SEVEN_ZIP)} -o/w/{into.name} "
        f"/w/{first_part.name} '{IMAGES}' -r"
    )
    # As root: 7-Zip is installed into the image as it runs.
    docker.run(gdal_image, ["sh", "-c", command], first_part.parent, as_root=True)


def delete_archive(first_part: Path) -> None:
    """Every part of an archive: X.7z, or X.7z.001 and on."""
    archive = re.escape(first_part.name.removesuffix(".001"))
    for file in first_part.parent.iterdir():
        if re.fullmatch(archive + r"(\.\d+)?", file.name):
            file.unlink()
