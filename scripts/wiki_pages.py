#!/usr/bin/env python3
"""
Fork: which of the map's things have a page in the wiki files kept on this computer
(Wikipedia's, GEM's: Kiwix's ZIM files), so their links open there
(docs/plans/archive/offline-wiki.md).

    uv run --project scripts --group wiki scripts/wiki_pages.py FOLDER
    uv run --project scripts --group wiki scripts/wiki_pages.py --if-changed
    uv run --project scripts --group wiki scripts/wiki_pages.py --files

FOLDER is only read. Written in data/map/wiki/: `pages.json`, each Wikidata item's pages by
wiki, as Kiwix's server names them, and photos/, the first photo of the article of items
without a picture here. `--if-changed`: the folder of last time, if its files or the items
known here aren't the same. `--files`: only says which wiki files the list was made from
(prepare-drive.sh).
"""

from __future__ import annotations

import argparse
import io
import json
import re
import sys
import urllib.parse
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path

from bs4 import BeautifulSoup
from libzim.reader import Archive  # type: ignore[import-untyped]
from PIL import Image, UnidentifiedImageError

# Run with python -I, Python doesn't look next to the script.
sys.path.insert(0, str(Path(__file__).resolve().parent))

from data_folders import IMAGES_DIR, WIKI_DIR, WIKIDATA_JSON_DIR
from gem_wiki import GEM_PAGE

PAGES_FILE = WIKI_DIR / "pages.json"
PHOTOS_DIR = WIKI_DIR / "photos"
# The whole Wikipedia of a language ("wikipedia_en_all_maxi_2024-01"), not one of its
# subjects; and GEM's (gem_wiki.py).
WIKIPEDIA = re.compile(r"wikipedia_([a-z-]+)_all(_maxi|_nopic|_mini)?_(\d{4}-\d{2})")
GEM = re.compile(r"gem-wiki_en_(\d{4}-\d{2})")
# With all its pictures, with none, only the articles' beginnings.
FLAVOURS = ("_mini", "_nopic", None, "_maxi")
# Smaller ones are icons; these names are a map's or a sign's.
SMALLEST_PHOTO = 120
NOT_A_PHOTO = re.compile(r"map|logo|locat|flag|coat_of|blason|icon|seal", re.IGNORECASE)
GEM_WIKI = "gem"


@dataclass(frozen=True)
class Wiki:
    """A wiki file: `name` is its language's code, or "gem"."""

    name: str
    file: Path
    archive: Archive

    def page(self, title: str) -> str | None:
        """Its address on Kiwix's server, if it's there."""
        path = self.prefix + title.strip().replace(" ", "_")
        if not self.archive.has_entry_by_path(path):
            return None
        return f"{self.file.stem}/{urllib.parse.quote(path)}"

    @property
    def prefix(self) -> str:
        """Files made before 2024 keep their articles apart."""
        return "" if self.archive.has_new_namespace_scheme else "A/"


@dataclass(frozen=True)
class Thing:
    """A Wikidata item known here: its articles' titles by wiki."""

    item: str
    titles: dict[str, str]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", nargs="?", type=Path)
    parser.add_argument("--if-changed", action="store_true")
    parser.add_argument("--files", action="store_true")
    args = parser.parse_args()
    before = kept()
    if args.files:
        say_files(before)
        return
    folder = args.folder or (Path(before["folder"]) if before else None)
    if folder is None:
        # Never set up: nothing to keep up to date.
        if args.if_changed:
            return
        parser.error("say which folder holds the wiki files")
    if not folder.is_dir():
        # An external disk not plugged in: the links known stay.
        sys.exit(f"No folder {folder}: the wiki links stay as they are.")
    made_from = sources(folder)
    if args.if_changed and before and before["made_from"] == made_from:
        return
    write(folder, made_from)


def kept() -> dict | None:
    return json.loads(PAGES_FILE.read_text()) if PAGES_FILE.exists() else None


def say_files(before: dict | None) -> None:
    """The files still there of those the list was made from."""
    if before:
        folder = Path(before["folder"])
        files = [folder / name for name in before["made_from"]["files"]]
        print("\n".join(str(file) for file in files if file.exists()))


def sources(folder: Path) -> dict:
    """What the list depends on: when they change, it's made again."""
    return {
        "files": sorted(file.name for file in best_files(folder).values()),
        "items": sum(1 for _ in WIKIDATA_JSON_DIR.glob("*.json")),
    }


def best_files(folder: Path) -> dict[str, Path]:
    """One file per wiki: the fullest, then the newest."""
    ranked = []
    for file in folder.glob("*.zim"):
        if found := WIKIPEDIA.fullmatch(file.stem):
            language, flavour, month = found.groups()
            ranked.append((FLAVOURS.index(flavour), month, language, file))
        elif found := GEM.fullmatch(file.stem):
            ranked.append((0, found.group(1), GEM_WIKI, file))
    return {name: file for _, _, name, file in sorted(ranked)}


def write(folder: Path, made_from: dict) -> None:
    wikis = [
        Wiki(name, file, Archive(file)) for name, file in best_files(folder).items()
    ]
    pages: dict[str, dict[str, str]] = {}
    PHOTOS_DIR.mkdir(parents=True, exist_ok=True)
    pictured = {file.stem for file in IMAGES_DIR.glob("*")}
    for thing in things():
        found = pages_of(thing, wikis)
        if not found:
            continue
        pages[thing.item] = found
        if thing.item not in pictured:
            keep_photo(thing, wikis)
    part = PAGES_FILE.with_suffix(".part")
    part.write_text(
        json.dumps({"folder": str(folder), "made_from": made_from, "pages": pages})
    )
    part.rename(PAGES_FILE)
    say(wikis, pages)


def say(wikis: list[Wiki], pages: dict[str, dict[str, str]]) -> None:
    for wiki in wikis:
        count = sum(wiki.name in found for found in pages.values())
        print(f"{wiki.file.name}: pages for {count} of the map's things")
    print(f"{sum(1 for _ in PHOTOS_DIR.iterdir())} photos from their articles")


def things() -> Iterator[Thing]:
    for file in sorted(WIKIDATA_JSON_DIR.glob("Q*.json")):
        entity = json.loads(file.read_text())
        titles = {
            site.removesuffix("wiki"): link["title"]
            for site, link in (entity.get("sitelinks") or {}).items()
        }
        for claim in (entity.get("claims") or {}).get(GEM_PAGE, []):
            if value := claim["mainsnak"].get("datavalue"):
                titles[GEM_WIKI] = value["value"]
        yield Thing(file.stem, titles)


def pages_of(thing: Thing, wikis: list[Wiki]) -> dict[str, str]:
    found = {}
    for wiki in wikis:
        title = thing.titles.get(wiki.name)
        page = wiki.page(title) if title else None
        if page:
            found[wiki.name] = page
    return found


def keep_photo(thing: Thing, wikis: list[Wiki]) -> None:
    """The first photo of the first article that has one."""
    if any(PHOTOS_DIR.glob(f"{thing.item}.*")):
        return
    for wiki in wikis:
        title = thing.titles.get(wiki.name)
        if title and wiki.page(title):
            for content in photos_in(wiki, title):
                image = Image.open(io.BytesIO(content))
                ending = (image.format or "jpeg").lower()
                (PHOTOS_DIR / f"{thing.item}.{ending}").write_bytes(content)
                return


def photos_in(wiki: Wiki, title: str) -> Iterator[bytes]:
    """The article's photos, in their order: no icon, map or logo."""
    path = wiki.prefix + title.strip().replace(" ", "_")
    article = wiki.archive.get_entry_by_path(path).get_item()
    page = BeautifulSoup(bytes(article.content), "html.parser")
    for image in page.find_all("img"):
        address = urllib.parse.urljoin(f"/{article.path}", str(image.get("src", "")))
        source = urllib.parse.unquote(address.partition("?")[0]).lstrip("/")
        if not re.search(r"\.jpe?g", source, re.IGNORECASE):
            continue
        if NOT_A_PHOTO.search(source.rpartition("/")[2]):
            continue
        if not wiki.archive.has_entry_by_path(source):
            continue
        content = bytes(wiki.archive.get_entry_by_path(source).get_item().content)
        if is_large(content):
            yield content


def is_large(content: bytes) -> bool:
    try:
        return min(Image.open(io.BytesIO(content)).size) >= SMALLEST_PHOTO
    except UnidentifiedImageError:
        # A kind Pillow doesn't read: not shown.
        return False


if __name__ == "__main__":
    main()
