#!/usr/bin/env python3
"""
Fork: the pages of Global Energy Monitor's wiki (gem.wiki: power plants, mines, pipelines)
that the map links to, as one file for Kiwix (docs/plans/offline-wiki.md). Kiwix has no
file of that wiki.

    uv run --project scripts --group wiki scripts/gem_wiki.py download
    uv run --project scripts --group wiki scripts/gem_wiki.py pack FOLDER

`download` asks for one page every few seconds, as the wiki's rules allow (article pages
and their pictures only), into data/downloads/extra/gem-wiki/; what's there already is
skipped, so a run stopped goes on where it was. `pack` writes gem-wiki_en_<month>.zim in
the folder given: the articles without the site's menus, scripts and trackers.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import html
import io
import json
import mimetypes
import time
import urllib.parse
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

from bs4 import BeautifulSoup, Tag
from libzim.writer import Creator, Hint, Item, StringProvider  # type: ignore[import-untyped]
from PIL import Image

import netsafe
from data_folders import EXTRA_DIR, WIKIDATA_JSON_DIR

SITE = "https://www.gem.wiki/"
# Wikidata's property for "Global Energy Monitor wiki page".
GEM_PAGE = "P13333"
FOLDER = EXTRA_DIR / "gem-wiki"
PAGES_DIR = FOLDER / "pages"
PICTURES_DIR = FOLDER / "pictures"
# Between two requests (seconds), one at a time.
PAUSE = 4.0
# Where the wiki's own pictures are; those of other sites are left out.
PICTURES = "/w/images/"
# Parts of an article that do nothing without the site.
USELESS = "script, link, style, iframe, input, button, noscript, form, .maps-map, .mw-editsection"
KEPT_ATTRIBUTES = {
    "href",
    "src",
    "alt",
    "id",
    "class",
    "colspan",
    "rowspan",
    "width",
    "height",
}
HOME = "Contents"
STYLE = """body{font:16px/1.5 sans-serif;max-width:60rem;margin:1rem auto;padding:0 1rem;color:#222}
table{border-collapse:collapse;margin:1rem 0}td,th{border:1px solid #bbb;padding:.3rem .6rem;text-align:left}
img{max-width:100%;height:auto}footer{border-top:1px solid #bbb;margin-top:2rem;font-size:.85rem;color:#555}"""
ICON_SIDE = 48
ICON_COLOUR = "#1f5f8b"


@dataclass(frozen=True)
class Page:
    name: str  # as in its address, "Datteln_power_station"
    title: str
    body: str


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("download")
    commands.add_parser("pack").add_argument("folder", type=Path)
    args = parser.parse_args()
    if args.command == "download":
        netsafe.run_until_connected(download)
    else:
        print(pack(args.folder))


def linked_pages(folder: Path = WIKIDATA_JSON_DIR) -> list[str]:
    """The names of the pages the map's things link to."""
    names = set()
    for file in folder.glob("*.json"):
        for claim in json.loads(file.read_text()).get("claims", {}).get(GEM_PAGE, []):
            value = claim["mainsnak"].get("datavalue")
            if value:
                names.add(value["value"].strip().replace(" ", "_"))
    return sorted(names)


def download() -> None:
    PAGES_DIR.mkdir(parents=True, exist_ok=True)
    PICTURES_DIR.mkdir(parents=True, exist_ok=True)
    names = linked_pages()
    for done, name in enumerate(names, 1):
        page = page_file(name)
        if not page.exists():
            fetch_to(urllib.parse.urljoin(SITE, urllib.parse.quote(name)), page)
        for address in pictures_of(read_page(page)):
            if not picture_file(address).exists():
                fetch_to(address, picture_file(address))
        if done % 50 == 0 or done == len(names):
            print(f"{time.strftime('%H:%M')} {done}/{len(names)}", flush=True)


def page_file(name: str) -> Path:
    return PAGES_DIR / f"{urllib.parse.quote(name, safe='')}.html.gz"


def picture_file(address: str) -> Path:
    """Named by its address's digest: some are too long for a file name."""
    ending = Path(urllib.parse.urlsplit(address).path).suffix.lower()
    return PICTURES_DIR / (hashlib.sha256(address.encode()).hexdigest()[:20] + ending)


def fetch_to(url: str, file: Path) -> None:
    """Kept whole or not at all; empty for a page or picture that no longer exists, so it
    isn't asked for again."""
    content = netsafe.fetch(url) or b""
    if file.suffix == ".gz":
        content = gzip.compress(content)
    part = file.with_suffix(".part")
    part.write_bytes(content)
    part.rename(file)
    time.sleep(PAUSE)


def read_page(file: Path) -> str:
    return gzip.decompress(file.read_bytes()).decode("utf-8", "replace")


def article_of(page: str) -> Tag | None:
    return BeautifulSoup(page, "html.parser").select_one("#mw-content-text")


def article_images(page: str) -> list[str]:
    """The addresses of all the pictures in a page's article."""
    article = article_of(page)
    if article is None:
        return []
    return [
        urllib.parse.urljoin(SITE, str(image.get("src", "")))
        for image in article.find_all("img")
    ]


def pictures_of(page: str) -> list[str]:
    """Those that are the wiki's own."""
    return [
        address
        for address in article_images(page)
        if address.startswith(urllib.parse.urljoin(SITE, PICTURES))
    ]


def pack(folder: Path) -> Path:
    """The Kiwix file, made in one go."""
    month = datetime.now().strftime("%Y-%m")
    file = folder / f"gem-wiki_en_{month}.zim"
    part = file.with_suffix(".zim.part")
    part.unlink(missing_ok=True)
    pages = list(kept_pages())
    with Creator(part).config_indexing(True, "eng") as creator:
        creator.set_mainpath(HOME)
        creator.add_illustration(icon(), ICON_SIDE)
        for page in pages:
            creator.add_item(
                Entry(page.name, page.title, "text/html", document(page).encode(), True)
            )
        creator.add_item(
            Entry(
                HOME, "Contents", "text/html", document(contents(pages)).encode(), True
            )
        )
        for picture in sorted(PICTURES_DIR.iterdir()):
            if picture.stat().st_size:
                kind = (
                    mimetypes.guess_type(picture.name)[0] or "application/octet-stream"
                )
                creator.add_item(
                    Entry(
                        f"pictures/{picture.name}",
                        "",
                        kind,
                        picture.read_bytes(),
                        False,
                    )
                )
        for name, value in metadata(month).items():
            creator.add_metadata(name, value)
    part.rename(file)
    say_pictures()
    return file


def say_pictures() -> None:
    """How many of the articles' pictures are in the file, and which aren't."""
    wanted = {
        address
        for name in linked_pages()
        if page_file(name).exists()
        for address in article_images(read_page(page_file(name)))
    }
    missing = sorted(address for address in wanted if not is_kept(address))
    print(f"{len(wanted) - len(missing)} of the articles' {len(wanted)} pictures kept")
    for address in missing:
        print(f"  not kept: {address}")


def is_kept(address: str) -> bool:
    file = picture_file(address)
    return file.exists() and file.stat().st_size > 0


def kept_pages() -> Iterator[Page]:
    names = {name for name in linked_pages() if page_file(name).exists()}
    for name in sorted(names):
        whole = read_page(page_file(name))
        article = article_of(whole)
        if article is None:
            continue
        heading = BeautifulSoup(whole, "html.parser").select_one("#firstHeading, h1")
        title = heading.get_text(" ", strip=True) if heading else name.replace("_", " ")
        yield Page(name, title, cleaned(article, names))


def cleaned(article: Tag, names: set[str]) -> str:
    """The article alone: its links to pages kept here lead to them, the others to the web."""
    for useless in article.select(USELESS):
        useless.decompose()
    for tag in article.find_all(True):
        tag.attrs = {
            key: value for key, value in tag.attrs.items() if key in KEPT_ATTRIBUTES
        }
    for link in article.find_all("a", href=True):
        link["href"] = address_here(str(link["href"]), names)
    for image in article.find_all("img"):
        address = urllib.parse.urljoin(SITE, str(image.get("src", "")))
        if is_kept(address):
            image["src"] = f"pictures/{picture_file(address).name}"
        else:
            image.decompose()
    return article.decode_contents()


def address_here(link: str, names: set[str]) -> str:
    if link.startswith("#"):
        return link
    address = urllib.parse.urljoin(SITE, link)
    parts = urllib.parse.urlsplit(address)
    name = urllib.parse.unquote(parts.path.lstrip("/")).replace(" ", "_")
    if address.startswith(SITE) and name in names:
        mark = f"#{parts.fragment}" if parts.fragment else ""
        return urllib.parse.quote(name, safe="") + mark
    return address


def contents(pages: list[Page]) -> Page:
    lines = [
        f'<li><a href="{urllib.parse.quote(page.name, safe="")}">{html.escape(page.title)}</a></li>'
        for page in sorted(pages, key=lambda page: page.title.casefold())
    ]
    return Page("", "Global Energy Monitor wiki", f"<ul>{''.join(lines)}</ul>")


def document(page: Page) -> str:
    online = html.escape(urllib.parse.urljoin(SITE, urllib.parse.quote(page.name)))
    title = html.escape(page.title)
    return (
        f'<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>{title}</title>'
        f"<style>{STYLE}</style></head><body><h1>{title}</h1>{page.body}"
        f'<footer>Global Energy Monitor wiki, CC BY-NC-SA 4.0. <a href="{online}">This page online</a></footer>'
        "</body></html>"
    )


def metadata(month: str) -> dict[str, str]:
    return {
        "Name": "gem-wiki_en",
        "Title": "Global Energy Monitor wiki",
        "Description": "Power plants, mines and pipelines linked from the map",
        "Creator": "Global Energy Monitor",
        "Publisher": "offline map",
        "Language": "eng",
        "Date": f"{month}-01",
    }


def icon() -> bytes:
    """Kiwix's list of files shows one for each."""
    out = io.BytesIO()
    Image.new("RGB", (ICON_SIDE, ICON_SIDE), ICON_COLOUR).save(out, "PNG")
    return out.getvalue()


class Entry(Item):
    """A page or a picture of the file."""

    def __init__(
        self, path: str, title: str, kind: str, content: bytes, is_page: bool
    ) -> None:
        super().__init__()
        self.path, self.title, self.kind, self.content, self.is_page = (
            path,
            title,
            kind,
            content,
            is_page,
        )

    def get_path(self) -> str:
        return self.path

    def get_title(self) -> str:
        return self.title

    def get_mimetype(self) -> str:
        return self.kind

    def get_contentprovider(self) -> StringProvider:
        return StringProvider(self.content)

    def get_hints(self) -> dict[Hint, int]:
        return {Hint.FRONT_ARTICLE: self.is_page}


if __name__ == "__main__":
    main()
