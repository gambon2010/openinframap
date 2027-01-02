"""Fork: the PMTiles files the backend serves from data/map/offline-maps/ (the background
maps and their companions, the trams' lanes, the terrain): a file open (Archive),
and the files of one kind in the folder (ArchiveFolder), opened again when they
change, so a download shows without a restart."""

from __future__ import annotations

import gzip
import json
import os
import zlib
from collections.abc import Callable
from functools import lru_cache
from pathlib import Path
from threading import Lock
from typing import Any, BinaryIO

from pmtiles.tile import deserialize_directory, deserialize_header, find_tile, zxy_to_tileid

# A PMTiles v3 header's length.
HEADER_BYTES = 127


def is_gzip(data: bytes) -> bool:
    return data[:2] == b"\x1f\x8b"


def unzipped(data: bytes) -> bytes:
    return gzip.decompress(data) if is_gzip(data) else data


class Archive:
    """One PMTiles file, open: each directory of its index read once (a
    big file's leaves: gzip, then varints). The pmtiles package's own Reader decodes them
    again for every tile, with no cache: 5 ms a tile against 0.01 ms here, measured on
    France's background map (2026-11-20).

    Read with pread, not mmap: Python waits for the disk holding its lock when a mapped
    page isn't in memory, and the whole backend with it (16 s at worst, on a busy disk)."""

    def __init__(self, path: Path, file: BinaryIO, header: Any, stamp: tuple[float, int]):
        self.path = path
        self.file = file
        self.header = header
        self.stamp = stamp  # (mtime, size): changed, opened again
        self.directory = lru_cache(maxsize=2048)(self._directory)

    @classmethod
    def open(cls, path: Path) -> Archive | None:
        try:
            stat = path.stat()
            file = path.open("rb")
            header = deserialize_header(os.pread(file.fileno(), HEADER_BYTES, 0))
        except Exception:  # noqa: BLE001 — not a PMTiles file (yet): left out
            return None
        return cls(path, file, header, (stat.st_mtime, stat.st_size))

    def read(self, offset: int, length: int) -> bytes:
        return os.pread(self.file.fileno(), length, offset)

    def _directory(self, offset: int, length: int) -> list:
        return deserialize_directory(self.read(offset, length))

    @property
    def area(self) -> str:
        return self.path.stem

    def get(self, z: int, x: int, y: int) -> bytes | None:
        """A tile's bytes as stored (gzip for Protomaps' files), None if not here."""
        entry = self.entry(z, x, y)
        return entry and self.content(entry)

    def has(self, z: int, x: int, y: int) -> bool:
        """Whether a tile is here (not read)."""
        return self.entry(z, x, y) is not None

    def entry(self, z: int, x: int, y: int) -> Any:
        """Where a tile is, from the index; None if not here."""
        h = self.header
        if not h["min_zoom"] <= z <= h["max_zoom"]:
            return None
        tile_id = zxy_to_tileid(z, x, y)
        offset, length = h["root_offset"], h["root_length"]
        for _ in range(4):  # the most levels of directories PMTiles has
            entry = find_tile(self.directory(offset, length), tile_id)
            if entry is None or entry.run_length:
                return entry
            # A leaf directory.
            offset, length = h["leaf_directory_offset"] + entry.offset, entry.length
        return None

    def tile_ids(self):
        """Every tile id in the file, from its directories (no tile read)."""
        for entry in self.entries():
            yield from range(entry.tile_id, entry.tile_id + entry.run_length)

    def entries(self):
        """The index's tiles: each entry one or several in a row, of the same content."""
        h = self.header

        def walk(offset: int, length: int):
            for entry in self.directory(offset, length):
                if entry.run_length:
                    yield entry
                else:
                    yield from walk(h["leaf_directory_offset"] + entry.offset, entry.length)

        yield from walk(h["root_offset"], h["root_length"])

    def metadata(self) -> dict[str, Any]:
        """What the file says about itself (JSON)."""
        h = self.header
        return json.loads(unzipped(self.read(h["metadata_offset"], h["metadata_length"])) or b"{}")

    def content(self, entry: Any) -> bytes:
        """The tile an entry is about."""
        return self.read(self.header["tile_data_offset"] + entry.offset, entry.length)


class ArchiveFolder:
    """The files of one kind in a folder (`wanted`: by their path; a name starting
    with a dot is one being written), each kept open while it doesn't change."""

    def __init__(self, folder: Path, wanted: Callable[[Path], bool]):
        self.folder = folder
        self.wanted = wanted
        self.open: dict[Path, Archive] = {}
        self.seen: tuple = ()
        # Tiles are asked for from several threads: the others wait while one opens the
        # files, rather than finding none (an empty tile, kept until the map moves).
        self.opening = Lock()

    def archives(self) -> list[Archive]:
        """The files there now, in name order."""
        try:
            paths = sorted(p for p in self.folder.iterdir() if self.wanted(p) and not p.name.startswith("."))
            listing = tuple((p, p.stat().st_mtime, p.stat().st_size) for p in paths)
        except OSError:
            return []
        with self.opening:
            if listing != self.seen:
                opened = {path: self.reopened(path, (mtime, size)) for path, mtime, size in listing}
                self.open = {path: archive for path, archive in opened.items() if archive}
                self.seen = listing
            return list(self.open.values())

    def reopened(self, path: Path, stamp: tuple[float, int]) -> Archive | None:
        """A file open: the one already open if unchanged."""
        old = self.open.get(path)
        return old if old and old.stamp == stamp else Archive.open(path)

    def get(self, path: Path) -> Archive | None:
        """A file of the folder by its path, if it's open (as of the last archives())."""
        return self.open.get(path)

    def named(self, name: str) -> Archive | None:
        """A file of the folder by its name, as the folder is now (a name that isn't
        one of its files, such as one with a path in it, finds nothing)."""
        return next((a for a in self.archives() if a.path.name == name), None)

    def version(self) -> str:
        """Changes when any of the files does (added, rebuilt, removed): the tiles'
        ETag, so the browser keeps a tile only as long as its files are the same."""
        self.archives()
        return f"{zlib.crc32(repr(self.seen).encode()):08x}"

    def first_tile(self, z: int, x: int, y: int) -> tuple[bytes, Archive] | None:
        """A tile from the first file (in name order) that has it."""
        for archive in self.archives():
            data = archive.get(z, x, y)
            if data:
                return data, archive
        return None
