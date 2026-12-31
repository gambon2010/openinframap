"""Which of the map's things have a page in the wiki files (scripts/wiki_pages.py)."""

import io
import json

import pytest
from libzim.writer import Creator, Hint, Item, StringProvider
from PIL import Image

import wiki_pages

ARTICLE = (
    '<html><body><img src="../I/Locator_map.jpg"><img src="../I/icon.svg.png">'
    '<img src="../I/The%20dam.jpg"></body></html>'
)


class Entry(Item):
    def __init__(self, path, kind, content):
        super().__init__()
        self.path, self.kind, self.content = path, kind, content

    def get_path(self):
        return self.path

    def get_title(self):
        return self.path

    def get_mimetype(self):
        return self.kind

    def get_contentprovider(self):
        return StringProvider(self.content)

    def get_hints(self):
        return {Hint.FRONT_ARTICLE: self.kind == "text/html"}


def picture(side):
    out = io.BytesIO()
    Image.new("RGB", (side, side)).save(out, "JPEG")
    return out.getvalue()


def wiki_file(folder, name, entries):
    with Creator(folder / f"{name}.zim").config_indexing(False, "eng") as creator:
        creator.set_mainpath(entries[0].path)
        for entry in entries:
            creator.add_item(entry)


@pytest.fixture
def folder(tmp_path, monkeypatch):
    kiwix, here = tmp_path / "kiwix", tmp_path / "here"
    for each in (kiwix, here / "images", here / "json", here / "wiki"):
        each.mkdir(parents=True)
    monkeypatch.setattr(wiki_pages, "IMAGES_DIR", here / "images")
    monkeypatch.setattr(wiki_pages, "WIKIDATA_JSON_DIR", here / "json")
    monkeypatch.setattr(wiki_pages, "PAGES_FILE", here / "wiki" / "pages.json")
    monkeypatch.setattr(wiki_pages, "PHOTOS_DIR", here / "wiki" / "photos")
    known = {
        "Q1": {"sitelinks": {"enwiki": {"title": "The Dam"}}},
        "Q2": {"sitelinks": {"enwiki": {"title": "The Dam"}, "frwiki": {"title": "B"}}},
        "Q3": {"sitelinks": {"enwiki": {"title": "Written since"}}},
    }
    for item, entity in known.items():
        (here / "json" / f"{item}.json").write_text(json.dumps(entity))
    (here / "images" / "Q2.jpg").write_bytes(b"x")
    wiki_file(
        kiwix,
        "wikipedia_en_all_maxi_2024-01",
        [
            Entry("The_Dam", "text/html", ARTICLE),
            Entry("I/Locator_map.jpg", "image/jpeg", picture(300)),
            Entry("I/The dam.jpg", "image/jpeg", picture(200)),
        ],
    )
    return kiwix


def run(monkeypatch, *arguments):
    monkeypatch.setattr("sys.argv", ["wiki_pages.py", *map(str, arguments)])
    wiki_pages.main()
    return wiki_pages.kept()


def test_the_pages_there_and_a_photo_where_there_is_none(folder, monkeypatch):
    found = run(monkeypatch, folder)
    page = {"en": "wikipedia_en_all_maxi_2024-01/The_Dam"}
    assert found["pages"] == {"Q1": page, "Q2": page}
    photos = list(wiki_pages.PHOTOS_DIR.iterdir())
    assert [photo.name for photo in photos] == ["Q1.jpeg"]
    assert Image.open(photos[0]).size == (200, 200)  # the dam, not the map


def test_made_again_only_when_something_changed(folder, monkeypatch):
    run(monkeypatch, folder)
    made = []
    monkeypatch.setattr(wiki_pages, "write", lambda *asked: made.append(asked))
    run(monkeypatch, "--if-changed")
    assert not made
    (wiki_pages.WIKIDATA_JSON_DIR / "Q4.json").write_text("{}")
    run(monkeypatch, "--if-changed")
    assert made[0][0] == folder


def test_the_files_the_list_was_made_from(folder, monkeypatch, capsys):
    run(monkeypatch, folder)
    (folder / "wikipedia_fr_all_maxi_2025-01.zim").touch()  # not in the list yet
    capsys.readouterr()
    run(monkeypatch, "--files")
    file = folder / "wikipedia_en_all_maxi_2024-01.zim"
    assert capsys.readouterr().out.split() == [str(file)]


def test_never_set_up_or_unplugged_nothing_is_touched(folder, monkeypatch):
    assert run(monkeypatch, "--if-changed") is None
    run(monkeypatch, folder)
    folder.rename(folder.with_name("away"))
    with pytest.raises(SystemExit):
        run(monkeypatch, "--if-changed")
    assert wiki_pages.kept()["pages"]


def test_the_fullest_then_the_newest_file_of_each_wiki(tmp_path):
    for name in (
        "wikipedia_en_all_maxi_2023-01",
        "wikipedia_en_all_maxi_2024-01",
        "wikipedia_en_all_nopic_2025-01",
        "wikipedia_en_medicine_maxi_2025-07",
        "wikipedia_fr_all_mini_2025-07",
        "gem-wiki_en_2026-12",
    ):
        (tmp_path / f"{name}.zim").touch()
    assert {
        wiki: file.stem for wiki, file in wiki_pages.best_files(tmp_path).items()
    } == {
        "en": "wikipedia_en_all_maxi_2024-01",
        "fr": "wikipedia_fr_all_mini_2025-07",
        "gem": "gem-wiki_en_2026-12",
    }
