"""src/fork/background/mvt.py: a tile's layers listed, kept or dropped, undecoded."""

import mapbox_vector_tile  # type: ignore[import-untyped]

from src.fork.background import mvt


def tile(*names: str) -> bytes:
    return mapbox_vector_tile.encode(
        [
            {"name": name, "features": [{"geometry": "POINT(1 1)", "properties": {"n": i}}]}
            for i, name in enumerate(names)
        ]
    )


def test_the_layers_in_order():
    assert [name for name, _ in mvt.layers(tile("water", "roads", "places"))] == ["water", "roads", "places"]


def test_kept_or_dropped_layers_still_decode():
    data = tile("water", "roads", "places")
    assert set(mapbox_vector_tile.decode(mvt.drop(data, {"roads"}))) == {"water", "places"}
    assert set(mapbox_vector_tile.decode(mvt.keep(data, {"roads"}))) == {"roads"}
    # A tile is its layers end to end: one dropped and another's added.
    joined = mvt.drop(data, {"roads"}) + tile("roads")
    assert set(mapbox_vector_tile.decode(joined)) == {"water", "places", "roads"}


def test_an_empty_tile():
    assert mvt.layers(b"") == []


def test_two_layers_of_one_name_as_one():
    def places(*named: tuple[str, dict]) -> bytes:
        return mapbox_vector_tile.encode(
            [{"name": "places", "features": [{"geometry": g, "properties": p} for g, p in named]}]
        )

    ours = places(("POINT(1 1)", {"name": "Metz", "kind": "city"}))
    theirs = places(("POINT(9 9)", {"kind": "town", "people": 300, "name": "Trier"}), ("POINT(5 5)", {}))
    features = mapbox_vector_tile.decode(mvt.merged(ours, theirs))["places"]["features"]
    assert [f["properties"] for f in features] == [
        {"name": "Metz", "kind": "city"},
        {"kind": "town", "people": 300, "name": "Trier"},
        {},
    ]
    assert [list(f["geometry"]["coordinates"]) for f in features] == [[1, 1], [9, 9], [5, 5]]
    assert mvt.merged(b"", theirs) == theirs
