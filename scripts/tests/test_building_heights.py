"""scripts/offline_maps/building_heights.py: France's building heights, one département
at a time."""

from pathlib import Path

import pytest

from offline_maps import basemap, building_heights, cli

NEWEST = "BDTOPO_3-5_TOUSTHEMES_GPKG_LAMB93_D067_2026-09-15"


@pytest.fixture
def folder(tmp_path, monkeypatch):
    """The heights' folder, IGN and the backend's step stood in for."""
    found = tmp_path / "building-heights"
    monkeypatch.setattr(building_heights, "FOLDER", found)
    monkeypatch.setattr(building_heights, "WORK", tmp_path / "cache")
    monkeypatch.setattr(building_heights, "editions", lambda *_: [NEWEST])
    monkeypatch.setattr(building_heights, "first_served", lambda names: names[0])
    monkeypatch.setattr(
        building_heights, "download_archive", lambda resource, work: work / "a.7z"
    )

    def unpack(archive: Path, into: Path, wanted: str, image: str) -> None:
        (into / "IGN").mkdir()
        (into / "IGN" / "BDT.gpkg").write_text(wanted)

    monkeypatch.setattr(building_heights, "unpack", unpack)

    def keep_buildings(gpkg: Path, out: Path) -> Path:
        out.write_text(gpkg.name)
        return out

    monkeypatch.setattr(building_heights, "keep_buildings", keep_buildings)
    return found


def test_a_departement_leaves_only_its_file(folder):
    cli.main(["building-heights", "--dept", "67", "2a"])
    assert sorted(p.name for p in folder.iterdir()) == [
        "fr-2a.heights",
        "fr-67.heights",
    ]
    assert building_heights.files()[1].read_text() == "BDT.gpkg"


def test_those_there_already_are_kept(folder, monkeypatch):
    folder.mkdir()
    (folder / "fr-67.heights").write_text("kept")
    monkeypatch.setattr(
        building_heights, "editions", lambda *_: pytest.fail("nothing to fetch")
    )
    cli.main(["building-heights", "--dept", "67"])
    assert (folder / "fr-67.heights").read_text() == "kept"


def test_only_the_whole_of_a_departement_in_a_geopackage():
    assert building_heights.EDITION.match(NEWEST)
    for other in ("SHP", "SQL"):
        assert not building_heights.EDITION.match(NEWEST.replace("GPKG", other))
    assert not building_heights.EDITION.match(NEWEST.replace("TOUSTHEMES", "TRANSPORT"))


def test_the_background_map_takes_them_when_they_are_there(tmp_path, monkeypatch):
    monkeypatch.setattr(basemap, "DATA_DIR", tmp_path)
    monkeypatch.setattr(basemap, "BASEMAP_DIR", tmp_path / "basemap")
    folder = tmp_path / "building-heights"
    folder.mkdir()
    monkeypatch.setattr(building_heights, "FOLDER", folder)
    given = f"-D{basemap.BUILDING_HEIGHTS_PROPERTY}=/w/building-heights"
    assert given not in basemap.planetiler_args("a", "b", "c", None)
    (folder / "fr-67.heights").touch()
    assert given in basemap.planetiler_args("a", "b", "c", None)


def test_the_property_is_the_one_the_map_s_build_reads():
    java = (
        basemap.TOOLS / "src/main/java/org/openinframap/basemap/BuildingHeights.java"
    ).read_text()
    assert f'FOLDER_PROPERTY = "{basemap.BUILDING_HEIGHTS_PROPERTY}"' in java
    assert f'FILES = "*{building_heights.SUFFIX}"' in java
