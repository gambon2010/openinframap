"""scripts/osm_objects.py: the fork's OpenStreetMap objects, each once, and what the
fork uses each as."""

import json

import osm_objects
from offline_maps import osm_extract

# The imposm mapping's shape (osm_filter.load_mapping), the sites' and places' only.
TABLES = {
    "site": {
        "type_mappings": {
            "points": {"amenity": ["townhall"], "military": ["__any__"]},
            "polygons": {
                "amenity": ["townhall"],
                "landuse": ["military", "landfill"],
                "military": ["__any__"],
            },
        }
    },
    "place": {
        "type_mappings": {
            "points": {"place": ["city", "country"]},
            "polygons": {"place": ["city"]},
        }
    },
}
RULES = osm_objects.Rules(TABLES)


def is_(tags: dict, geometry_type: str = "Polygon") -> list[str]:
    return osm_objects.what_it_is(tags, geometry_type, RULES)


def test_a_named_building_but_not_an_unnamed_one():
    assert is_({"building": "church", "name": "Chapelle"}) == ["building"]
    assert is_({"building": "yes"}) == []
    # building=no: a name on something that says it isn't one.
    assert is_({"building": "no", "name": "Parking"}) == []


def test_a_town_hall_is_a_building_a_point_of_interest_and_a_site():
    tags = {"building": "civic", "amenity": "townhall", "name": "Mairie"}
    assert is_(tags) == ["building", "poi", "site"]


def test_sites_as_imposm_maps_them():
    assert is_({"landuse": "military"}) == ["site"]
    # Not every landuse: only the mapping's values.
    assert is_({"landuse": "farmland"}) == []
    # Any value of military, unnamed too.
    assert is_({"military": "bunker"}, "Point") == ["site"]
    # A line isn't a site (imposm maps points and areas).
    assert is_({"military": "trench"}, "LineString") == []


def test_places_points_only_for_the_large_ones():
    assert is_({"place": "country", "name": "France"}, "Point") == ["place"]
    assert is_({"place": "country", "name": "France"}) == []
    assert is_({"place": "city", "name": "Strasbourg"}) == ["place"]


def test_interiors_pieces_and_points_of_interest():
    assert is_({"indoor": "room", "level": "1"}) == ["indoor"]
    assert is_({"indoor": "no", "level": "0"}) == []
    assert is_({"shop": "bakery", "name": "Paul", "level": "0"}, "Point") == [
        "indoor",
        "poi",
    ]
    # Unnamed: not a point of interest.
    assert is_({"shop": "bakery"}, "Point") == []


def test_tag_filter_expressions_carry_the_values():
    assert RULES.expressions() == [
        "nwr/amenity=townhall",
        "nwr/landuse=landfill,military",
        "nwr/military",
        "nwr/place=city,country",
    ]


def test_cut_in_two_passes_then_exported(tmp_path, monkeypatch):
    ran = []
    monkeypatch.setattr(
        osm_extract.docker,
        "run_service",
        lambda service, args, mount, at: ran.append(args),
    )
    lines = osm_objects.cut_objects(
        tmp_path / "france-latest.osm.pbf", RULES, tmp_path / "work"
    )
    first, second, export = ran
    assert first[1:4] == ["tags-filter", "/w/france-latest.osm.pbf", "nwr/name"]
    assert "nwr/landuse=landfill,military" in first and "nwr/shop" not in first
    # Among the named ones, their keys whatever the value.
    assert second[1:3] == ["tags-filter", "/w/used.osm.pbf"] and "nwr/shop" in second
    assert "nwr/building" in second and "nwr/name" not in second
    assert export[1:3] == ["export", "/w/kept.osm.pbf"]
    assert lines == tmp_path / "work" / "objects.geojsonseq"


def test_a_row_each_object_used(tmp_path):
    square = {"type": "Polygon", "coordinates": [[[0, 0], [1, 0], [1, 1], [0, 0]]]}
    lines = tmp_path / "objects.geojsonseq"
    features = [
        {"@type": "way", "@id": 1, "building": "church", "name": "Chapelle"},
        # A relation's member the cut keeps with it: nothing the fork uses.
        {"@type": "way", "@id": 2, "building": "yes"},
    ]
    lines.write_text(
        "\n".join(
            json.dumps({"type": "Feature", "geometry": square, "properties": p})
            for p in features
        )
    )
    (row,) = osm_objects.object_rows(lines, RULES)
    assert row[:3] == ["w1", "Chapelle", "{building}"]
    assert json.loads(row[3]) == {"building": "church", "name": "Chapelle"}


def test_the_mappers_bookkeeping_left_out():
    tags = {
        "name": "Paul",
        "source": "survey",
        "source:name": "sign",
        "check_date": "2024-01-01",
        "sourcetype": "x",
    }
    # By key or key prefix: "sourcetype" is another key.
    assert osm_objects.without_bookkeeping(tags) == {"name": "Paul", "sourcetype": "x"}
