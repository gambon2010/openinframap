"""scripts/offline_maps/osm_extract.py, railways.py, taxiways.py: an area's railway
lines and taxiways cut out of its OpenStreetMap extract (the build's, or
downloaded) with osmium."""

import os

import pytest

from offline_maps import osm_extract, railways, taxiways


@pytest.fixture
def ran(monkeypatch):
    calls = []

    def osmium(service, args, mount, **options):
        calls.append(((service, args, mount), options))
        out = args[args.index("-o") + 1].removeprefix("/w/")
        (mount / out).write_bytes(b"cut")

    monkeypatch.setattr(osm_extract.docker, "run_service", osmium)
    return calls


def test_the_railways_cut_out_of_the_builds_extract(tmp_path, monkeypatch, ran):
    osm = tmp_path / "osm"
    osm.mkdir()
    (osm / "france-latest.osm.pbf").write_bytes(b"extract")
    maps = tmp_path / "offline-maps"
    maps.mkdir()
    monkeypatch.setattr(osm_extract, "OSM_DIR", osm)
    railways.make_railways(maps, "france")
    ((service, args, mount), kwargs) = ran[0]
    assert service == "osmium" and mount == tmp_path and kwargs["at"] == "/w"
    assert args[:3] == ["osmium", "tags-filter", "/w/osm/france-latest.osm.pbf"]
    assert args[3] == "w/railway=" + ",".join(railways.KINDS)
    assert args[4] == "r/route=" + ",".join(railways.ROUTES)
    # In place once whole: a cut stopped half-way isn't taken for a finished one.
    assert args[5:7] == ["-o", "/w/offline-maps/.france.railways.osm.pbf"]
    assert [path.name for path in maps.iterdir()] == ["france.railways.osm.pbf"]


def test_cut_out_again_after_an_openstreetmap_update(tmp_path, monkeypatch):
    monkeypatch.setattr(osm_extract, "OSM_DIR", tmp_path)
    extract, cut = tmp_path / "france-latest.osm.pbf", tmp_path / "cut.osm.pbf"
    assert not osm_extract.is_cut_out("france", cut)
    cut.write_bytes(b"cut")
    assert osm_extract.is_cut_out("france", cut)
    extract.write_bytes(b"newer")
    os.utime(cut, (1000, 1000))
    assert not osm_extract.is_cut_out("france", cut)


def test_the_taxiways_and_runways_cut_out_alike(tmp_path, monkeypatch, ran):
    (tmp_path / "france-latest.osm.pbf").write_bytes(b"extract")
    monkeypatch.setattr(osm_extract, "OSM_DIR", tmp_path)
    taxiways.make_taxiways(tmp_path, "france")
    ((_, args, _), _) = ran[0]
    assert args[3:] == [
        "w/aeroway=taxiway,runway",
        "-o",
        "/w/.france.taxiways.osm.pbf",
        "--overwrite",
    ]


def test_the_extract_downloaded_when_the_build_left_none(tmp_path, monkeypatch):
    got = []
    monkeypatch.setattr(osm_extract, "OSM_DIR", tmp_path)
    monkeypatch.setattr(
        osm_extract.Index, "pbf_url", lambda self, area: f"https://x/{area}.osm.pbf"
    )
    monkeypatch.setattr(
        osm_extract.netsafe,
        "fetch_file",
        lambda url, path, **k: got.append((url, path)),
    )
    assert (
        osm_extract.osm_extract("luxembourg") == tmp_path / "luxembourg-latest.osm.pbf"
    )
    assert got == [
        ("https://x/luxembourg.osm.pbf", tmp_path / "luxembourg-latest.osm.pbf")
    ]


def test_no_extract_known_stops(tmp_path, monkeypatch):
    monkeypatch.setattr(osm_extract, "OSM_DIR", tmp_path)
    monkeypatch.setattr(osm_extract.Index, "pbf_url", lambda self, area: None)
    with pytest.raises(SystemExit):
        osm_extract.osm_extract("atlantis")
