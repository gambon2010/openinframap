"""src/fork/wikidata_offline.py: popups from the offline Wikidata cache."""

import asyncio
import json

import httpx

from src.fork import wikidata_offline as wo


def run(coroutine):
    return asyncio.run(coroutine)


def test_cache_lookups(tmp_path):
    (tmp_path / "Q1.json").write_text(json.dumps({"id": "Q1"}))
    (tmp_path / "Q2.json").write_text("not json")
    (tmp_path / "Q3.jpg").write_bytes(b"x")
    assert wo.cached_entity("Q1", tmp_path) == {"id": "Q1"}
    assert wo.cached_entity("Q2", tmp_path) is None
    assert wo.cached_entity("Q9", tmp_path) is None
    assert wo.local_image("Q3", tmp_path) == "/local-images/Q3.jpg"
    assert wo.local_image("Q9", tmp_path) is None


def test_entity_from_the_cache_first_and_none_without_network(tmp_path, monkeypatch):
    monkeypatch.setattr(wo, "WIKIDATA_JSON_DIR", tmp_path)
    (tmp_path / "Q1.json").write_text(json.dumps({"id": "Q1"}))
    asked = []

    async def online(wikidata_id, client):
        asked.append(wikidata_id)
        if wikidata_id == "Q3":
            raise httpx.ConnectError("no network")
        return {"id": wikidata_id, "online": True}

    get = wo.offline_get_wikidata(online)
    assert run(get("Q1", None)) == {"id": "Q1"}  # no request
    assert run(get("Q2", None)) == {"id": "Q2", "online": True}
    assert run(get("Q3", None)) is None
    assert asked == ["Q2", "Q3"]


def test_the_item_shown_gets_its_downloaded_picture(tmp_path, monkeypatch):
    monkeypatch.setattr(wo, "IMAGES_DIR", tmp_path)
    (tmp_path / "Q5.png").write_bytes(b"x")

    async def commons(filename, client, width=300):
        if filename == "offline.jpg":
            raise httpx.ReadTimeout("no network")
        return {"imageinfo": [{"thumburl": f"https://commons/{filename}"}]}

    thumbnail = wo.offline_get_commons_thumbnail(commons)

    async def details(wikidata_id, client):
        # As upstream's wikidata_json: the picture asked for by file name.
        return (await thumbnail("Plant.jpg", client)) or {}

    shown = wo.remembering_item(details)
    assert run(shown("Q5", None))["imageinfo"] == [{"thumburl": "/local-images/Q5.png"}]
    assert run(shown("Q6", None))["imageinfo"][0]["thumburl"] == "https://commons/Plant.jpg"
    assert run(thumbnail("offline.jpg", None)) is None


def test_installed_where_upstream_uses_them():
    from src import data
    from src.views import area, wikidata

    wo.install()
    wo.install()  # once
    assert data.get_wikidata is wikidata.get_wikidata is area.get_wikidata
    assert data.get_wikidata.__wrapped__.__module__ == "src.data"
    assert wikidata.get_commons_thumbnail is area.get_commons_thumbnail
    assert wikidata.wikidata_json.__wrapped__.__module__ == "src.views.wikidata"


def test_images_are_served_before_their_folder_exists(tmp_path):
    """data/map/ is read-only in the backend's container: it can't make the images'
    folder, and must start and answer without it (bug: a new installation's build
    stopped). Until the folder is there: not found."""
    from starlette.applications import Starlette
    from starlette.routing import Mount
    from starlette.testclient import TestClient

    from src.fork.wikidata_offline import ImagesFolder

    folder = tmp_path / "images"
    client = TestClient(Starlette(routes=[Mount("/i", app=ImagesFolder(folder))]))
    assert client.get("/i/Q1.jpg").status_code == 404
    folder.mkdir()
    (folder / "Q1.jpg").write_bytes(b"jpeg")
    assert client.get("/i/Q1.jpg").status_code == 200


def test_starlette_fails_every_request_while_its_folder_is_missing(tmp_path):
    """Why ImagesFolder checks first: StaticFiles with check_dir off still raises."""
    import pytest
    from starlette.applications import Starlette
    from starlette.routing import Mount
    from starlette.staticfiles import StaticFiles
    from starlette.testclient import TestClient

    missing = StaticFiles(directory=str(tmp_path / "missing"), check_dir=False)
    client = TestClient(Starlette(routes=[Mount("/i", app=missing)]))
    with pytest.raises(RuntimeError):
        client.get("/i/Q1.jpg")


def test_the_pages_and_the_photo_of_the_wiki_files_kept_here(tmp_path, monkeypatch):
    monkeypatch.setattr(wo, "WIKI_DIR", tmp_path)

    async def details(wikidata_id, client):
        return {"thumbnail": "/local-images/Q1.jpg"} if wikidata_id == "Q1" else {}

    shown = wo.remembering_item(details)
    assert run(shown("Q1", None))["local_pages"] == {}  # no list made
    pages = {"Q1": {"en": "wikipedia_en/A/Plant"}, "Q2": {"gem": "gem-wiki_en/Plant"}}
    (tmp_path / "pages.json").write_text(json.dumps({"pages": pages}))
    (tmp_path / "photos").mkdir()
    for item in ("Q1", "Q2"):
        (tmp_path / "photos" / f"{item}.jpeg").write_bytes(b"x")
    assert run(shown("Q1", None)) == {"thumbnail": "/local-images/Q1.jpg", "local_pages": pages["Q1"]}
    assert run(shown("Q2", None)) == {
        "thumbnail": "/wiki-photos/Q2.jpeg",
        "article_photo": True,
        "local_pages": pages["Q2"],
    }
