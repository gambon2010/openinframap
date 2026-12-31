"""
Fork: Wikidata offline. Upstream's popups ask Wikidata and Wikimedia Commons for a
feature's details and picture; here they come from the cache scripts/fetch_images.py
fills (data/map/wikidata_json/, data/map/images/), and without a network the popup just
has less instead of an error. Upstream's files stay as they are: `install()` wraps
their functions, where they're defined (data.py) and where they're imported
(views/wikidata.py, views/area.py), when the fork's routes load.

- get_wikidata: the cached entity JSON first; no network: None.
- get_commons_thumbnail: the picture downloaded for the item being shown
  (/local-images/<id>.<ext>) first; no network: None.
- wikidata_json: also says which of the item's pages are in the wiki files kept on this
  computer (`local_pages`: scripts/wiki_pages.py), and gives the article's first photo when
  the item has no picture (`article_photo`).
- ImagesFolder: serves the pictures (/local-images), not found until their folder
  exists (data/map/ is read-only here: the scripts make it).
"""

from __future__ import annotations

import contextvars
import json
import logging
from functools import lru_cache, wraps
from pathlib import Path
from typing import Any

import httpx

from starlette.concurrency import run_in_threadpool
from starlette.responses import PlainTextResponse
from starlette.staticfiles import StaticFiles
from starlette.types import Receive, Scope, Send

from .paths import IMAGES_DIR, WIKI_DIR, WIKIDATA_JSON_DIR

logger = logging.getLogger(__name__)

# The Wikidata item whose details are being made (views/wikidata.wikidata_json),
# so its picture can be the one downloaded for it.
_current_item: contextvars.ContextVar[str | None] = contextvars.ContextVar("item", default=None)


class ImagesFolder(StaticFiles):
    """The downloaded pictures: Starlette's StaticFiles, but "not found" while the folder
    doesn't exist (StaticFiles fails every request then; the backend can't make it,
    data/map/ being read-only in its container)."""

    def __init__(self, folder: Path) -> None:
        super().__init__(directory=str(folder), check_dir=False)
        self.folder = folder

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if not self.folder.is_dir():
            await PlainTextResponse("Not Found", status_code=404)(scope, receive, send)
            return
        await super().__call__(scope, receive, send)


def cached_entity(wikidata_id: str, folder: Path | None = None) -> dict | None:
    """The entity JSON fetch_images.py saved, None if it isn't there."""
    path = (folder or WIKIDATA_JSON_DIR) / f"{wikidata_id}.json"
    try:
        return json.loads(path.read_text())
    except (OSError, json.JSONDecodeError):
        return None


def local_image(wikidata_id: str, folder: Path | None = None, address: str = "/local-images") -> str | None:
    """The address of the picture kept for an item, if any: fetch_images.py's, or another
    folder's, served at `address`."""
    matches = sorted((folder or IMAGES_DIR).glob(f"{wikidata_id}.*"))
    return f"{address}/{matches[0].name}" if matches else None


def with_local_wiki(wikidata_id: str, found: dict) -> dict:
    """An item's details with its pages in the wiki files kept here, and a photo from its
    article when it has no picture."""
    added: dict[str, Any] = {"local_pages": wiki_pages().get(wikidata_id, {})}
    photo = None if found.get("thumbnail") else local_image(wikidata_id, WIKI_DIR / "photos", "/wiki-photos")
    if photo:
        added |= {"thumbnail": photo, "article_photo": True}
    return found | added


def wiki_pages(file: Path | None = None) -> dict[str, dict[str, str]]:
    """Each item's pages by wiki ("en", "gem"), as Kiwix's server names them; read again when
    the list is made again."""
    file = file or WIKI_DIR / "pages.json"
    try:
        return _read_pages(file, file.stat().st_mtime_ns)
    except FileNotFoundError:
        # No wiki files here: the links go online.
        return {}


@lru_cache(maxsize=1)
def _read_pages(file: Path, _made: int) -> dict[str, dict[str, str]]:
    return json.loads(file.read_text())["pages"]


def offline_get_wikidata(original):
    @wraps(original)
    async def get_wikidata(wikidata_id: str, client: httpx.AsyncClient) -> dict | None:
        cached = await run_in_threadpool(cached_entity, wikidata_id)
        if cached is not None:
            return cached
        try:
            return await original(wikidata_id, client)
        except httpx.TransportError:
            logger.warning("No network: could not fetch wikidata entity %s", wikidata_id)
            return None

    return get_wikidata


def offline_get_commons_thumbnail(original):
    @wraps(original)
    async def get_commons_thumbnail(filename: str, client: httpx.AsyncClient, *args: Any, **kw: Any):
        item = _current_item.get()
        local = await run_in_threadpool(local_image, item) if item else None
        if local:
            return {"imageinfo": [{"thumburl": local}]}
        try:
            return await original(filename, client, *args, **kw)
        except httpx.TransportError:
            logger.warning("No network: could not fetch Commons thumbnail for %s", filename)
            return None

    return get_commons_thumbnail


def remembering_item(original):
    """views/wikidata.wikidata_json, telling the thumbnail which item it's for, and adding
    what the wiki files kept here have of it."""

    @wraps(original)
    async def wikidata_json(wikidata_id: str, http_client: httpx.AsyncClient):
        token = _current_item.set(wikidata_id)
        try:
            found = await original(wikidata_id, http_client)
        finally:
            _current_item.reset(token)
        return None if found is None else await run_in_threadpool(with_local_wiki, wikidata_id, found)

    return wikidata_json


_installed = False


def install() -> None:
    """Wrap upstream's functions (once), in every module that holds them."""
    global _installed
    if _installed:
        return
    from .. import data
    from ..views import area, wikidata

    get_wikidata = offline_get_wikidata(data.get_wikidata)
    get_thumbnail = offline_get_commons_thumbnail(data.get_commons_thumbnail)
    for module in (data, wikidata, area):
        if hasattr(module, "get_wikidata"):
            module.get_wikidata = get_wikidata  # type: ignore[attr-defined]
        if hasattr(module, "get_commons_thumbnail"):
            module.get_commons_thumbnail = get_thumbnail  # type: ignore[attr-defined]
    wikidata.wikidata_json = remembering_item(wikidata.wikidata_json)  # type: ignore[method-assign]
    _installed = True
