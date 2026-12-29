"""Tegola's layers and their ids. A layer listing its id among its fields stops Tegola
from starting (and with it, every map's tiles: generate_tegola_config.py then leaves
out the id column it needs; indoor_building did, 2026-11-23). And the backend finds a
map feature by the id its tile gave (map_data.py): the same column."""

import re
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[2]
LAYERS = ROOT / "tegola" / "layers.fork.yml"
UPSTREAM_LAYERS = ROOT / "tegola" / "layers.yml"
MAP_DATA = ROOT / "web-backend" / "src" / "fork" / "map_data.py"


def test_no_layer_lists_its_id_among_its_fields():
    layers = yaml.safe_load(LAYERS.read_text())["layers"]
    listed = [
        layer["name"]
        for layer in layers
        if layer.get("id_field") in {field["name"] for field in layer.get("fields", [])}
    ]
    assert listed == []


def test_the_backend_finds_a_feature_by_the_id_its_tile_gives():
    tile_id = {
        layer["name"]: layer.get("id_field")
        for file in (UPSTREAM_LAYERS, LAYERS)
        for layer in yaml.safe_load(file.read_text())["layers"]
    }
    looked_up = dict(
        re.findall(r'^    "(\w+)": \("[\w.]+", "(\w+)"\),$', MAP_DATA.read_text(), re.M)
    )
    assert "sites_area" in looked_up
    assert looked_up == {layer: tile_id.get(layer) for layer in looked_up}
