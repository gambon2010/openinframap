"""scripts/osm_objects.py: the fork's OpenStreetMap objects, each once, and what the
fork uses each as."""

import csv
import gzip
import json

import osm_objects
from offline_maps import osm_extract


def is_(tags: dict, geometry_type: str = "Polygon") -> list[str]:
    return osm_objects.what_it_is(tags, geometry_type)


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
    found = osm_objects.expressions()
    assert "nwr/landuse=landfill,military,port" in found
    # Any value of military.
    assert "nwr/military" in found
    assert any(
        e.startswith("nwr/place=") and "country" in e and "village" in e for e in found
    )


def test_a_sites_key_the_first_that_matches_as_imposm_kept():
    assert (
        osm_objects.site_key({"landuse": "military", "military": "barracks"})
        == "landuse"
    )
    assert (
        osm_objects.site_key({"military": "barracks", "office": "government"})
        == "office"
    )
    assert (
        osm_objects.site_key({"aeroway": "aerodrome", "landuse": "military"})
        == "aeroway"
    )
    # A key there with a value that isn't a site's: the next.
    assert (
        osm_objects.site_key({"amenity": "bench", "military": "bunker"}) == "military"
    )
    assert osm_objects.site_key({"amenity": "bench"}) is None


def test_cut_in_two_passes_then_exported(tmp_path, monkeypatch):
    ran = []
    monkeypatch.setattr(
        osm_extract.docker,
        "run_service",
        lambda service, args, mount, at: ran.append(args),
    )
    kept, lines = osm_objects.cut_objects(
        tmp_path / "france-latest.osm.pbf", tmp_path / "work"
    )
    first, second, export = ran
    assert first[1:4] == ["tags-filter", "/w/france-latest.osm.pbf", "nwr/name"]
    assert "nwr/landuse=landfill,military,port" in first and "nwr/shop" not in first
    # The groups (osm_groups.py), with their members.
    assert "r/type=site,building" in first and "r/type=site,building" in second
    # Among the named ones, their keys whatever the value.
    assert second[1:3] == ["tags-filter", "/w/used.osm.pbf"] and "nwr/shop" in second
    assert "nwr/building" in second and "nwr/name" not in second
    assert export[1:3] == ["export", "/w/kept.osm.pbf"]
    assert (kept, lines) == (
        tmp_path / "work" / "kept.osm.pbf",
        tmp_path / "work" / "objects.geojsonseq",
    )


def rows_of(tmp_path, features: list[tuple[dict, dict]]) -> tuple[list, list]:
    """The objects' and the named pieces' rows write_line_rows makes of these
    (geometry, properties) features."""
    lines = tmp_path / "objects.geojsonseq"
    lines.write_text(
        "\n".join(
            json.dumps({"type": "Feature", "geometry": g, "properties": p})
            for g, p in features
        )
    )
    osm_objects.write_line_rows(lines, tmp_path)
    with gzip.open(tmp_path / osm_objects.OBJECTS_FILE, "rt") as f:
        objects = list(csv.reader(f))
    with gzip.open(tmp_path / osm_objects.NAMED_WAYS_FILE, "rt") as f:
        named_ways = list(csv.reader(f))
    return objects, named_ways


SQUARE = {"type": "Polygon", "coordinates": [[[0, 0], [1, 0], [1, 1], [0, 0]]]}
LINE = {"type": "LineString", "coordinates": [[0, 0], [1, 1]]}


def test_a_row_each_object_used(tmp_path):
    objects, named_ways = rows_of(
        tmp_path,
        [
            (
                SQUARE,
                {"@type": "way", "@id": 1, "building": "church", "name": "Chapelle"},
            ),
            # A relation's member the cut keeps with it: nothing the fork uses.
            (SQUARE, {"@type": "way", "@id": 2, "building": "yes"}),
        ],
    )
    (row,) = objects
    assert row[:4] == ["w1", "Chapelle", "{building}", ""]
    assert json.loads(row[4]) == {"building": "church", "name": "Chapelle"}
    assert named_ways == []


def test_a_named_street_is_a_named_piece_not_an_object(tmp_path):
    objects, named_ways = rows_of(
        tmp_path,
        [
            (
                LINE,
                {
                    "@type": "way",
                    "@id": 3,
                    "highway": "residential",
                    "name": "Rue de la Gare",
                },
            )
        ],
    )
    assert objects == []
    (row,) = named_ways
    assert row[:7] == ["w3", "Rue de la Gare", "street", "residential", "", "", ""]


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


def test_when_the_hours_were_checked_is_kept_with_them():
    checked = {"check_date": "2024-01-01", "check_date:opening_hours": "2025-02-03"}
    assert osm_objects.without_bookkeeping(checked) == {}
    with_hours = {"opening_hours": "24/7", **checked}
    assert osm_objects.without_bookkeeping(with_hours) == with_hours


def test_the_rows_reused_for_the_same_extract_and_code(tmp_path, monkeypatch):
    extract = tmp_path / "france-latest.osm.pbf"
    extract.write_bytes(b"pbf")
    made, loaded = [], []

    def make_rows(extract, rows, stamp):
        made.append(rows)
        rows.mkdir(exist_ok=True)
        osm_objects.write_stamp(rows / "stamp", stamp)

    monkeypatch.setattr(osm_objects, "make_rows", make_rows)
    monkeypatch.setattr(
        osm_objects, "load_objects", lambda connection, rows: loaded.append(rows) or 0
    )
    monkeypatch.setattr(osm_objects.psycopg2, "connect", lambda url: None)
    monkeypatch.setattr(
        osm_objects.sys, "argv", ["osm_objects.py", "--extract", str(extract)]
    )
    monkeypatch.setattr(osm_objects, "OSM_CACHE_DIR", tmp_path)
    osm_objects.main()
    osm_objects.main()
    rows = tmp_path / "france-latest.objects"
    # Made once, loaded each time.
    assert made == [rows] and loaded == [rows, rows]


def test_rows_made_in_part_not_reused(tmp_path, monkeypatch):
    def cut_fails(extract, work):
        raise RuntimeError("osmium stopped")

    monkeypatch.setattr(osm_objects, "cut_objects", cut_fails)
    monkeypatch.setattr(osm_objects, "WORK", tmp_path / "work")
    rows = tmp_path / "rows"
    rows.mkdir()
    (rows / "stamp").write_text("old")
    try:
        osm_objects.make_rows(tmp_path / "x.osm.pbf", rows, "new")
    except RuntimeError:
        pass
    # Its stamp gone: made again next time.
    assert not (rows / "stamp").exists()
