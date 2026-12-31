"""scripts/offline_maps/basemap.py: an area's background map made with Planetiler and
Protomaps' profile from its OpenStreetMap extract."""

import json

import pytest

from offline_maps import basemap, building_heights, cli


@pytest.fixture(autouse=True)
def no_building_heights(tmp_path, monkeypatch):
    """Whatever was fetched on this computer."""
    monkeypatch.setattr(building_heights, "FOLDER", tmp_path / "building-heights")


def test_planetiler_reads_each_input_from_the_sources():
    args = basemap.planetiler_args(
        "/w/sources/osm/x.osm.pbf", "/w/clip.geojson", "/w/out.pmtiles", None
    )
    assert args[:4] == [
        "java",
        f"-Xmx{basemap.JAVA_MEMORY}",
        "-jar",
        "/tiles/protomaps-basemap.jar",
    ]
    assert "--osm_path=/w/sources/osm/x.osm.pbf" in args
    assert "--osm_water_path=/w/sources/basemap/water-polygons-split-3857.zip" in args
    # Its working files on Docker's disk, not data/'s.
    assert f"--tmpdir={basemap.WORK}" in args
    assert "--clip=/w/clip.geojson" in args and "--maxzoom=15" in args
    # No numbering areas: no numbers asked for.
    assert not any(arg.startswith("-Doim.") for arg in args)


def test_numbers_asked_for_with_the_areas():
    args = basemap.planetiler_args(
        "/w/x.osm.pbf", "/w/clip.geojson", "/w/out.pmtiles", "/w/areas.geojson"
    )
    assert args[:3] == [
        "java",
        f"-Xmx{basemap.JAVA_MEMORY}",
        "-Doim.numbering.areas=/w/areas.geojson",
    ]


def test_the_outline_as_a_feature_collection(tmp_path):
    outline = tmp_path / "area.geojson"
    outline.write_text(
        json.dumps(
            {"type": "Polygon", "coordinates": [[[0, 0], [1, 0], [1, 1], [0, 0]]]}
        )
    )
    clip = json.loads(basemap.clip_file(outline, tmp_path / "clip.geojson").read_text())
    assert clip["type"] == "FeatureCollection"
    assert clip["features"][0]["geometry"]["type"] == "Polygon"


def test_its_edition_the_openstreetmap_datas_date():
    assert (
        basemap.osm_edition(
            {"planetiler:osm:osmosisreplicationtime": "2026-10-13T20:21:31Z"}
        )
        == "20261013"
    )
    assert basemap.osm_edition({}) == ""


def test_inputs_downloaded_once(tmp_path, monkeypatch):
    fetched = []
    monkeypatch.setattr(basemap, "BASEMAP_DIR", tmp_path)
    monkeypatch.setattr(
        basemap.netsafe, "fetch_file", lambda url, path: fetched.append(path.name)
    )
    (tmp_path / "qrank.csv.gz").write_bytes(b"there")
    basemap.fetch_inputs()
    assert "qrank.csv.gz" not in fetched and len(fetched) == len(basemap.INPUTS) - 1


def test_its_working_files_removed_after_a_run(tmp_path, monkeypatch):
    monkeypatch.setattr(basemap, "BASEMAP_DIR", tmp_path)
    monkeypatch.setattr(basemap, "MAKING_DIR", tmp_path)
    monkeypatch.setattr(basemap, "DATA_DIR", tmp_path)
    monkeypatch.setattr(basemap, "fetch_inputs", lambda: None)
    monkeypatch.setattr(basemap, "osm_extract", lambda area: tmp_path / "x.osm.pbf")
    monkeypatch.setattr(basemap, "write_manifest", lambda out, area: None)
    areas = tmp_path / "x.numbering-areas.geojson"

    def numbering_areas(outline, out, db_url):
        out.write_text("{}")
        return out

    def planetiler(service, args, mount, at):
        # Made from them: there while it runs, then the map written.
        assert areas.exists() and (tmp_path / "x.clip.geojson").exists()
        (tmp_path / ".x.partial.pmtiles").write_bytes(b"tiles")

    monkeypatch.setattr(basemap, "numbering_areas", numbering_areas)
    monkeypatch.setattr(basemap.docker, "run_service", planetiler)
    outline = tmp_path / "outline.geojson"
    outline.write_text(
        json.dumps(
            {"type": "Polygon", "coordinates": [[[0, 0], [1, 0], [1, 1], [0, 0]]]}
        )
    )
    assert basemap.make_basemap(tmp_path, "x", outline).read_bytes() == b"tiles"
    assert not areas.exists() and not (tmp_path / "x.clip.geojson").exists()


def test_a_map_made_from_the_same_kept(tmp_path, monkeypatch):
    monkeypatch.setattr(basemap, "BASEMAP_DIR", tmp_path)
    monkeypatch.setattr(basemap, "MAKING_DIR", tmp_path)
    monkeypatch.setattr(basemap, "DATA_DIR", tmp_path)
    monkeypatch.setattr(basemap, "fetch_inputs", lambda: None)
    monkeypatch.setattr(basemap, "osm_extract", lambda area: tmp_path / "x.osm.pbf")
    monkeypatch.setattr(basemap, "write_manifest", lambda out, area: None)
    monkeypatch.setattr(basemap, "numbering_areas", lambda outline, out, db_url: None)
    runs = []

    def planetiler(service, args, mount, at):
        runs.append(args)
        (tmp_path / ".x.partial.pmtiles").write_bytes(b"tiles")

    monkeypatch.setattr(basemap.docker, "run_service", planetiler)
    outline = tmp_path / "outline.geojson"
    outline.write_text(
        json.dumps(
            {"type": "Polygon", "coordinates": [[[0, 0], [1, 0], [1, 1], [0, 0]]]}
        )
    )
    basemap.make_basemap(tmp_path, "x", outline)
    basemap.make_basemap(tmp_path, "x", outline)
    assert len(runs) == 1
    # Another outline: made again.
    outline.write_text(
        json.dumps(
            {"type": "Polygon", "coordinates": [[[0, 0], [2, 0], [2, 2], [0, 0]]]}
        )
    )
    basemap.make_basemap(tmp_path, "x", outline)
    assert len(runs) == 2


def test_building_heights_deleted_since_are_fetched_again(tmp_path, monkeypatch):
    # A map made with two départements' heights, one of them since deleted.
    (tmp_path / "x.json").write_text(json.dumps({"building_heights": ["01", "67"]}))
    folder = tmp_path / "building-heights"
    folder.mkdir()
    (folder / "fr-67.heights").touch()
    fetched = []
    monkeypatch.setattr(
        building_heights, "fetch_departement", lambda code, image: fetched.append(code)
    )
    building_heights.fetch_missing(basemap.heights_in(tmp_path / "x.pmtiles"))
    assert fetched == ["01"]
    # A map made without any (another country): nothing to fetch.
    assert basemap.heights_in(tmp_path / "y.pmtiles") == []


def test_a_map_says_whose_building_heights_it_has(tmp_path, monkeypatch):
    folder = tmp_path / "building-heights"
    folder.mkdir()
    (folder / "fr-2a.heights").touch()
    monkeypatch.setattr(basemap, "read_metadata", lambda out: {})
    basemap.write_manifest(tmp_path / "x.pmtiles", "x")
    assert basemap.heights_in(tmp_path / "x.pmtiles") == ["2A"]


def test_what_is_missing_is_listed(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(basemap, "BASEMAP_DIR", tmp_path)
    for name, _, _ in basemap.INPUTS[1:]:
        (tmp_path / name).write_bytes(b"there")
    (tmp_path / "france.json").write_text('{"building_heights": ["01", "02"]}')
    monkeypatch.setattr(
        basemap.building_heights, "file_of", lambda code: tmp_path / f"{code}.heights"
    )
    (tmp_path / "01.heights").write_bytes(b"there")
    cli.main(["missing-sources", "--area", "france", "--maps-dir", str(tmp_path)])
    name, url, _ = basemap.INPUTS[0]
    assert capsys.readouterr().out.splitlines() == [
        f"{url}\t{name}",
        "\tthe building heights of 1 départements, about 300 MB",
    ]
