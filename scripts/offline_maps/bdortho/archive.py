"""IGN's aerial photos: the images out of a département's archive (ign_downloads.py)."""

from __future__ import annotations

from pathlib import Path

from ..ign_downloads import delete_archive, unpack

IMAGES = "*.jp2"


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
    unpack(first_part, into, IMAGES, gdal_image)
    delete_archive(first_part)
    images = sorted(into.rglob(IMAGES))
    if not images:
        raise RuntimeError(f"No JPEG 2000 images in {first_part.name}.")
    return images
