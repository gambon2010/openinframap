"""scripts/indoor.py: buildings' interiors from osm_object's pieces: what each piece
is, and the floors it's on."""

import indoor


def test_the_floors_a_level_names():
    assert indoor.levels_of("0") == [0.0]
    assert indoor.levels_of("1;3") == [1.0, 3.0]
    assert indoor.levels_of("0-3") == [0.0, 1.0, 2.0, 3.0]
    assert indoor.levels_of("-2--1") == [-2.0, -1.0]
    assert indoor.levels_of("0.5") == [0.5]


def test_a_level_not_understood_names_none():
    assert indoor.levels_of("ground") == []
    assert indoor.levels_of("") == []


def test_what_each_piece_is():
    assert indoor.indoor_kind({"indoor": "room"}) == "room"
    assert indoor.indoor_kind({"indoor": "yes", "highway": "steps"}) == "stairs"
    assert indoor.indoor_kind({"highway": "elevator", "level": "0"}) == "elevator"
    assert indoor.indoor_kind({"conveying": "forward", "level": "1"}) == "escalator"
    assert indoor.indoor_kind({"indoor": "shop"}) == "room"
    assert indoor.indoor_kind({"shop": "bakery", "level": "0"}) == "poi"


def test_outside_left_out():
    assert (
        indoor.indoor_kind({"indoor": "no", "level": "0", "amenity": "bench"}) is None
    )


def test_a_row_each_piece_with_its_floors():
    point = '{"type": "Point", "coordinates": [7.7, 48.5]}'
    found = [
        ("w1", {"indoor": "room", "level": "1;2", "name": "Salle 204"}, point),
        ("n2", {"shop": "bakery", "level": ""}, point),
        ("n3", {"indoor": "no", "level": "0"}, point),
    ]
    rows = list(indoor.indoor_rows(iter(found)))
    assert [row[:9] for row in rows] == [
        ["w1", "room", "Salle 204", "", "1;2", "1.0", "2.0", "True", "False"],
        # No floor written: the ground floor for now; kept only inside an interior or a building.
        ["n2", "poi", "", "", "0", "0.0", "0.0", "False", "True"],
    ]
    assert rows[0][10] == point
