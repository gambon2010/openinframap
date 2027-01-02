"""src/fork/background_build/neighbours.py: a map made here, filled past its region from
the world map in the tiles its edge goes through."""

import gzip
import json

import mapbox_vector_tile  # type: ignore[import-untyped]
import pytest
import shapely

from src.fork import background
from src.fork.background_build import beyond_area, neighbours, tiles, zoomed_out
from src.fork.pmtiles_files import Archive

from .test_background import make

# A zoom 15 tile at the top left of its zoom 14 one, and so on up to zoom 8.
X, Y = 130 << 7, 88 << 7
WHOLE = "POLYGON((0 0,4096 0,4096 4096,0 4096,0 0))"


def tile(**layers: list[tuple[str, dict]]) -> bytes:
    return mapbox_vector_tile.encode(
        [
            {"name": name, "features": [{"geometry": g, "properties": p} for g, p in features]}
            for name, features in layers.items()
        ],
        default_options={"y_coord_down": True},
    )


@pytest.fixture
def companion(tmp_path):
    """Of a region with one zoom 15 tile, in a country the world map has whole."""
    motorway = {"kind": "highway", "kind_detail": "motorway", "min_zoom": 4}
    world = tile(
        earth=[(WHOLE, {"kind": "world"})],
        roads=[("LINESTRING(0 10,4096 10)", motorway)],
        places=[("POINT(1 1)", {"name": "ours, in the region"}), ("POINT(40 40)", {"name": "theirs"})],
    )
    make(tmp_path / "world.pmtiles", {(8, X >> 7, Y >> 7): world})
    ours = tile(
        earth=[("POLYGON((0 0,2048 0,2048 2048,0 2048,0 0))", {"kind": "ours"})],
        pois=[("POINT(1 1)", {"kind": "bench"})],
    )
    path = tmp_path / "region.pmtiles"
    # Bare land next to it, as in the margin a region is cut with.
    bare = {
        (z, (X >> (15 - z)) + 1, Y >> (15 - z)): tile(earth=[(WHOLE, {"kind": "earth"})]) for z in (12, 15)
    }
    make(path, {(z, X >> (15 - z), Y >> (15 - z)): ours for z in range(8, 16)} | bare)
    path.with_suffix(".json").write_text(json.dumps({"made_from": "openstreetmap"}))
    return Archive.open(zoomed_out.make(path, workers=1))


def layers_at(companion: Archive, z: int, x: int = 0, y: int = 0) -> dict:
    data = companion.get(z, (X >> (15 - z)) + x, (Y >> (15 - z)) + y)
    return mapbox_vector_tile.decode(gzip.decompress(data)) if data else {}


@pytest.mark.parametrize("z", range(9, 15))
def test_the_regions_own_then_the_worlds_past_it(companion, z):
    ours, *theirs = layers_at(companion, z)["earth"]["features"]
    assert ours["properties"] == {"kind": "ours"}
    assert {f["properties"]["kind"] for f in theirs} == {"world"}
    # Everything but the region's zoom 15 tile, whose share halves at each zoom.
    covered = sum(mapbox_area(f) for f in theirs) / 4096**2
    assert covered == pytest.approx(1 - 0.25 ** (15 - z), abs=0.07)


def mapbox_area(feature: dict) -> float:
    rings = feature["geometry"]["coordinates"]
    return sum(abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(r, r[1:]))) / 2 for r in rings[:1])


def test_places_and_roads_only_past_the_region(companion):
    names = [f["properties"]["name"] for f in layers_at(companion, 9)["places"]["features"]]
    assert names == ["theirs"]
    for z in range(8, 15):
        assert layers_at(companion, z)["roads"]["features"], z


def test_a_tile_wholly_past_the_region_is_the_worlds_enlarged(companion):
    assert not layers_at(companion, 12, x=1)
    served = background.Archives(companion.path.parent)
    x, y = X >> 3, Y >> 3
    # Bare land in the region's map there; then nothing in it at all.
    for tile_x in (x + 1, x + 5):
        data, archive = served.tile(12, tile_x, y)
        assert archive.area == "world"
        (land,) = mapbox_vector_tile.decode(data)["earth"]["features"]
        assert land["properties"] == {"kind": "world"}
        assert mapbox_area(land) >= 4096**2
    # Inside, the region's own; where the world has nothing either, no tile.
    assert served.tile(15, X, Y)[1].area == "region"
    assert served.tile(12, 0, 0) is None


def test_the_region_is_where_theres_more_than_land(tmp_path):
    land = tile(earth=[(WHOLE, {"kind": "earth"})])
    used = tile(earth=[(WHOLE, {"kind": "earth"})], pois=[("POINT(1 1)", {"kind": "bench"})])
    # A ring of used tiles around an empty field, bare land past them, then the sea.
    ring = {(15, X + x, Y + y): used for x in range(3) for y in range(3)}
    make(tmp_path / "r.pmtiles", ring | {(15, X + 1, Y + 1): land, (15, X + 3, Y): land, (15, X + 4, Y): b""})
    region = neighbours.region_of(Archive.open(tmp_path / "r.pmtiles"))
    west, _, _, north = tiles.tile_bounds(15, X, Y)
    _, south, east, _ = tiles.tile_bounds(15, X + 2, Y + 2)
    whole = shapely.box(west, south, east, north)
    assert shapely.area(shapely.symmetric_difference(region, whole)) < 1e-4 * shapely.area(whole)


def test_a_tile_of_sea_the_cut_goes_through_is_outside():
    half = "POLYGON((0 0,4096 0,0 4096,0 0))"
    assert neighbours.is_bare(tile(water=[(half, {"kind": "ocean"})]))
    assert not neighbours.is_bare(tile(water=[(WHOLE, {"kind": "ocean"})]))
    assert not neighbours.is_bare(tile(water=[(half, {"kind": "ocean"})], pois=[("POINT(1 1)", {})]))


def test_tiles_side_by_side_leave_no_gaps():
    block = tiles.children(10, 518, 353, 15)
    area = beyond_area.covered(block, 15)
    assert len(shapely.get_parts(area)) == 1
    for z in range(10, 15):
        assert not neighbours.partly_in(z, tiles.children(10, 518, 353, z), area)
