"""IGN's aerial photos: IGN's download service (an Atom listing): a département's
editions, and the files of one."""

from __future__ import annotations

import re
import urllib.parse
import xml.etree.ElementTree as ET
from pathlib import Path

import netsafe

LISTING = "https://data.geopf.fr/telechargement/resource/BDORTHO"
# The colour photos, 20 cm, JPEG 2000, Lambert 93: BDORTHO_2-0_RVB-0M20_JP2-E080_
# LAMB93_D067_2024-01-01 (version, département, edition).
EDITION = re.compile(
    r"^BDORTHO_(\d+)-(\d+)_RVB-0M20_JP2-E080_LAMB93_D(\w{3})_(\d{4}-\d{2}-\d{2})$"
)
ATOM = "{http://www.w3.org/2005/Atom}"
GPF = "{https://data.geopf.fr/annexes/ressources/xsd/gpf_dl.xsd}"


def edition_date(resource: str) -> str:
    """An edition's date ("2024-01-01") from its resource name (IGN's listing, as
    EDITION reads it)."""
    found = EDITION.match(resource)
    if not found:
        raise ValueError(f"Not one of IGN's BD ORTHO editions: {resource}")
    return found.group(4)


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


def colour_editions(code: str) -> list[str]:
    """A département's colour 20 cm editions IGN lists (resource names), newest first."""
    zone = f"D{code.zfill(3)}"
    editions = []
    for entry in entries(f"{LISTING}?zone={zone}"):
        title = (entry.findtext(f"{ATOM}title") or "").strip()
        match = EDITION.match(title)
        if match and match.group(3) == zone[1:]:
            major, minor, _, date = match.groups()
            editions.append((date, int(major), int(minor), title))
    return [title for *_, title in sorted(editions, reverse=True)]


def latest_edition(code: str) -> str:
    """The newest colour 20 cm edition of a département whose archive IGN serves (its
    resource name). IGN can list an edition it doesn't serve (Vienne's 2023 one in
    November 2026: a 404): the one before it is taken."""
    editions = colour_editions(code)
    if not editions:
        raise RuntimeError(f"IGN has no 20 cm colour photos of département {code}.")
    for resource in editions:
        parts, _ = archive_files(resource)
        if parts:
            return resource
    raise RuntimeError(f"IGN lists photos of département {code} but serves none.")


def archive_files(resource: str) -> tuple[list[tuple[str, int]], str | None]:
    """The archive's parts (URL, size), in order, and its md5 list's URL."""
    parts, md5 = [], None
    for entry in entries(f"{LISTING}/{urllib.parse.quote(resource)}"):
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
