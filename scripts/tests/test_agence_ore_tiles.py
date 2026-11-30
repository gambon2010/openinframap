"""scripts/extradata/agence_ore_tiles.py: Agence ORE's lines and pipes kept out of the
database, as compressed parts, and the tile file made from them."""

import gzip

import pytest

from extradata import agence_ore_tiles as tiles


@pytest.fixture
def kept(tmp_path, monkeypatch):
    """The kept parts and the tile file in a folder of their own."""
    monkeypatch.setattr(tiles, "DATA_DIR", tmp_path)
    monkeypatch.setattr(tiles, "KEPT_DIR", tmp_path / "kept")
    monkeypatch.setattr(tiles, "COUNTS", tmp_path / "kept" / "counts.json")
    monkeypatch.setattr(tiles, "TILES", tmp_path / "fr-agence-ore.pmtiles")
    (tmp_path / "kept").mkdir()
    return tmp_path


def a_part(kept, name: str, lines: int) -> None:
    with gzip.open(kept / "kept" / f"{name}.geojsonseq.gz", "wt") as f:
        f.writelines("{}\n" for _ in range(lines))
    tiles.note_count(name, lines)


def test_the_parts_counts_add_up(kept):
    a_part(kept, "reseau-aerien-basse-tension-bt", 3)
    a_part(kept, "infrastructures-reseau-gaz", 2)
    assert tiles.kept_parts() == [
        "infrastructures-reseau-gaz",
        "reseau-aerien-basse-tension-bt",
    ]
    assert tiles.kept_count() == 5
    assert tiles.count_lines(tiles.part_file("infrastructures-reseau-gaz")) == 2


def test_a_part_kept_again_replaces_its_count(kept):
    a_part(kept, "infrastructures-reseau-gaz", 2)
    a_part(kept, "infrastructures-reseau-gaz", 7)
    assert tiles.kept_count() == 7


def test_nothing_kept_no_tile_file(kept, monkeypatch):
    monkeypatch.setattr(
        tiles.docker, "run_service", lambda *a, **k: pytest.fail("ran tippecanoe")
    )
    assert tiles.kept_count() == 0
    assert tiles.make_tiles() is None


def test_the_tile_file_made_from_every_part(kept, monkeypatch):
    a_part(kept, "reseau-aerien-basse-tension-bt", 1)
    a_part(kept, "infrastructures-reseau-gaz", 1)
    ran = []

    def tippecanoe(service, args, mount, at):
        ran.append(args)
        # Written through a partial file: the map never reads half a file.
        partial = args[
            [a.startswith("--output=") for a in args].index(True)
        ].removeprefix("--output=")
        # tippecanoe writes the format the extension names: MBTiles for any other.
        assert partial.endswith(".pmtiles")
        (kept / partial.removeprefix(f"{at}/")).write_bytes(b"tiles")

    monkeypatch.setattr(tiles.docker, "run_service", tippecanoe)
    assert tiles.make_tiles() == tiles.TILES and tiles.TILES.read_bytes() == b"tiles"
    (args,) = ran
    assert args[-2:] == [
        "/w/kept/infrastructures-reseau-gaz.geojsonseq.gz",
        "/w/kept/reseau-aerien-basse-tension-bt.geojsonseq.gz",
    ]
    assert "--no-feature-limit" in args and "--maximum-zoom=14" in args


def test_forgetting_the_source_deletes_what_it_kept(kept):
    a_part(kept, "infrastructures-reseau-gaz", 1)
    tiles.TILES.write_bytes(b"tiles")
    tiles.forget()
    assert (
        tiles.kept_parts() == []
        and not tiles.TILES.exists()
        and tiles.kept_count() == 0
    )
