"""GEM's wiki packed for Kiwix (scripts/gem_wiki.py)."""

import gzip
import json

import pytest
from libzim.reader import Archive

import gem_wiki

ARTICLE = """<html><body><nav>Menu</nav><h1 id="firstHeading">Datteln power station</h1>
<div id="mw-content-text"><script>track()</script><p onclick="x()">Coal, <a href="/Other_plant#Units">other</a>
<a href="/Far_plant">far</a></p><img src="https://wikiworks-gem-images.s3.amazonaws.com/main/a.png"><img src="https://ads.example/b.png"></div></body></html>"""


@pytest.fixture
def folder(tmp_path, monkeypatch):
    for name in ("pages", "pictures", "wikidata"):
        (tmp_path / name).mkdir()
    monkeypatch.setattr(gem_wiki, "PAGES_DIR", tmp_path / "pages")
    monkeypatch.setattr(gem_wiki, "PICTURES_DIR", tmp_path / "pictures")
    for number, page in enumerate(("Datteln_power_station", "Other plant")):
        claim = {"mainsnak": {"datavalue": {"value": page}}}
        (tmp_path / "wikidata" / f"Q{number}.json").write_text(
            json.dumps({"claims": {"P13333": [claim]}})
        )
    names = gem_wiki.linked_pages(tmp_path / "wikidata")
    monkeypatch.setattr(gem_wiki, "linked_pages", lambda: names)
    for name in names:
        gem_wiki.page_file(name).write_bytes(gzip.compress(ARTICLE.encode()))
    gem_wiki.picture_file(
        "https://wikiworks-gem-images.s3.amazonaws.com/main/a.png"
    ).write_bytes(b"picture")
    return tmp_path


def page_in(archive: Archive, path: str) -> str:
    return bytes(archive.get_entry_by_path(path).get_item().content).decode()


def test_only_the_wiki_s_own_pictures_are_fetched():
    assert gem_wiki.pictures_of(ARTICLE) == [
        "https://wikiworks-gem-images.s3.amazonaws.com/main/a.png"
    ]


def test_the_file_holds_the_articles_alone(folder):
    archive = Archive(gem_wiki.pack(folder))
    page = page_in(archive, "Datteln_power_station")
    assert "Coal" in page and "<h1>Datteln power station</h1>" in page
    assert not any(
        gone in page for gone in ("track()", "onclick", "Menu", "ads.example")
    )
    assert archive.main_entry.get_item().path == gem_wiki.HOME
    assert archive.has_fulltext_index


def test_links_lead_to_the_pages_kept_and_the_others_online(folder):
    page = page_in(Archive(gem_wiki.pack(folder)), "Datteln_power_station")
    assert 'href="Other_plant#Units"' in page
    assert 'href="https://www.gem.wiki/Far_plant"' in page


def test_a_page_s_picture_is_in_the_file(folder):
    archive = Archive(gem_wiki.pack(folder))
    path = f"pictures/{gem_wiki.picture_file('https://wikiworks-gem-images.s3.amazonaws.com/main/a.png').name}"
    assert f'src="{path}"' in page_in(archive, "Datteln_power_station")
    assert bytes(archive.get_entry_by_path(path).get_item().content) == b"picture"
