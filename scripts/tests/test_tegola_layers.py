"""Tegola's layers and their ids. A layer listing its id among its fields stops Tegola
from starting (and with it, every map's tiles: generate_tegola_config.py then leaves
out the id column it needs; indoor_building did, 2026-11-23). And the backend finds a
map feature by the number the frontend sends (map_data.py): the same column."""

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


def test_the_backend_finds_a_feature_by_the_number_the_frontend_sends():
    """The feature's osm_id when its tiles give one, else their id (map-feature.ts,
    highlight.ts)."""
    sent = {
        layer["name"]: "osm_id" if gives_osm_id(layer) else layer.get("id_field")
        for file in (UPSTREAM_LAYERS, LAYERS)
        for layer in yaml.safe_load(file.read_text())["layers"]
    }
    looked_up = dict(
        re.findall(r'^    "(\w+)": \("[\w.]+", "(\w+)"\),$', MAP_DATA.read_text(), re.M)
    )
    assert looked_up["sites_area"] == "osm_id"
    assert looked_up == {layer: sent.get(layer) for layer in looked_up}


def gives_osm_id(layer: dict) -> bool:
    fields = {field["name"] for field in layer.get("fields", [])}
    return "osm_id" in fields | {layer.get("id_field")}


def test_tiles_made_ahead_are_of_zooms_their_map_has():
    """lib/tiles.sh: sooner than a map's first layer, Tegola answers with an error."""
    first_zooms: dict[str, int] = {}
    for file in (UPSTREAM_LAYERS, LAYERS):
        for layer in yaml.safe_load(file.read_text())["layers"]:
            for name in layer.get("map", []):
                zoom = layer.get("min_zoom", 0)
                first_zooms[name] = min(zoom, first_zooms.get(name, zoom))
    tiles_sh = (ROOT / "scripts" / "lib" / "tiles.sh").read_text()
    made_ahead = re.findall(r"\[(\w+)\]=(\d+)", tiles_sh)
    assert made_ahead
    for name, zoom in made_ahead:
        assert int(zoom) >= first_zooms[name], name
