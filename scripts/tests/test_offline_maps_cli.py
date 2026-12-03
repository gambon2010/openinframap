"""offline_maps/cli.py: each command's arguments as the scripts and the menu give
them, and the defaults the others get (what reaches run_command; nothing runs)."""

import argparse

import pytest

import data_folders

from offline_maps import cli
from offline_maps.bdortho import TILER_IMAGE
from offline_maps.extract import PMTILES_IMAGE
from offline_maps.sources import GDAL_IMAGE, SENTINEL2

OFFLINE_MAPS_DIR = str(data_folders.OFFLINE_MAPS_DIR)


@pytest.fixture
def parsed(monkeypatch) -> list[argparse.Namespace]:
    """What main() would run: its arguments, recorded instead."""
    given: list[argparse.Namespace] = []
    monkeypatch.setattr(cli, "run_command", given.append)
    return given


def arguments(parsed, *argv: str) -> dict:
    cli.main(list(argv))
    return vars(parsed[-1])


def test_the_menu_by_default_asks(parsed):
    assert arguments(parsed, "maps") == {
        "command": "maps",
        "maps_dir": OFFLINE_MAPS_DIR,
        "index": None,
        "region": "",
        "source": None,
        "area": None,
        "units": None,
        "zoom": None,
        "resume": False,
        "queued": False,
        "queue_only": False,
        "yes": False,
    }


def test_the_menu_without_questions(parsed):
    given = arguments(
        parsed,
        "maps",
        "--source",
        "fr_ign",
        "--units",
        "67",
        "2A",
        "--zoom",
        "18",
        "--yes",
    )
    assert (given["source"], given["units"], given["zoom"], given["yes"]) == (
        "fr_ign",
        ["67", "2A"],
        18,
        True,
    )


def test_an_unknown_source_refused(parsed):
    with pytest.raises(SystemExit):
        cli.main(["maps", "--source", "nowhere"])


def test_overview(parsed):
    assert arguments(parsed, "overview", "--out", "w.pmtiles") == {
        "command": "overview",
        "out": "w.pmtiles",
        "pmtiles_image": PMTILES_IMAGE,
    }


def test_regional_to_sentinel_2_s_last_zoom(parsed):
    assert arguments(parsed, "regional", "--world", "--out", "s.pmtiles") == {
        "command": "regional",
        "outline": None,
        "world": True,
        "maxzoom": SENTINEL2.last_zoom,
        "out": "s.pmtiles",
        "gdal_image": GDAL_IMAGE,
        "pmtiles_image": PMTILES_IMAGE,
    }


def test_regional_zoom_from_9(parsed):
    with pytest.raises(SystemExit):
        cli.main(["regional", "--world", "--out", "s.pmtiles", "--maxzoom", "8"])


def test_detailed_needs_a_source_and_an_outline(parsed):
    with pytest.raises(SystemExit):
        cli.main(["detailed", "--out", "d.pmtiles"])


def test_bdortho_to_zoom_17_at_full_speed(parsed, monkeypatch):
    monkeypatch.delenv("OIM_MAX_RATE", raising=False)
    assert arguments(parsed, "bdortho", "--dept", "67", "68", "--maps-dir", "m") == {
        "command": "bdortho",
        "dept": ["67", "68"],
        "maxzoom": 17,
        "maps_dir": "m",
        "max_rate": 0.0,
        "gdal_image": GDAL_IMAGE,
        "tiler_image": TILER_IMAGE,
        "pmtiles_image": PMTILES_IMAGE,
    }


def test_bdortho_speed_cap_from_the_environment(parsed, monkeypatch):
    monkeypatch.setenv("OIM_MAX_RATE", "2.5")
    assert (
        arguments(parsed, "bdortho", "--dept", "67", "--maps-dir", "m")["max_rate"]
        == 2.5
    )


def test_basemap(parsed):
    assert arguments(parsed, "basemap", "--area", "world", "--maps-dir", "m") == {
        "command": "basemap",
        "area": "world",
        "outline": None,
        "size": None,
        "maxzoom": None,
        "build": None,
        "maps_dir": "m",
    }


@pytest.mark.parametrize("command", ["zoomed-out", "terrain-sea"])
def test_an_area_s_extra_layers(parsed, command):
    assert arguments(parsed, command, "--area", "france") == {
        "command": command,
        "area": "france",
        "maps_dir": OFFLINE_MAPS_DIR,
    }


def test_terrain_needs_its_outline(parsed):
    with pytest.raises(SystemExit):
        cli.main(["terrain", "--area", "france"])


@pytest.mark.parametrize("command", ["imagery", "summary"])
def test_for_the_scripts(parsed, command):
    assert arguments(parsed, command) == {
        "command": command,
        "maps_dir": OFFLINE_MAPS_DIR,
    }


def test_sources(parsed):
    assert arguments(parsed, "sources") == {"command": "sources"}
