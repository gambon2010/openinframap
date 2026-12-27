"""scripts/osm_markers.py: which points and lines the search finds by a number on a road
or a railway, and the road, line and number it reads from their tags (taken from
France's extract)."""

from osm_markers import marker_kind, marker_row, road_number


def row(tags: dict, geometry_type: str = "Point") -> list[str]:
    kind = marker_kind(tags, geometry_type)
    assert kind is not None
    return marker_row("n1", tags, kind, "{}")[1:5]


def test_a_distance_marker_s_road_and_pr_from_its_own_tags():
    assert row({"highway": "milestone", "distance": "12", "ref": "D 422"}) == [
        "road_marker",
        "D 422",
        "12",
        "",
    ]
    assert (
        row({"highway": "milestone", "distance": "49", "ref:highway": "A 6"})[1]
        == "A 6"
    )
    assert (
        row(
            {
                "highway": "milestone",
                "distance": "0",
                "carriageway_ref": "D 31E2",
                "ref": "D 31",
            }
        )[1]
        == "D 31E2"
    )


def test_a_road_and_pr_written_in_its_reference():
    assert row({"highway": "milestone", "ref": "D933PR6U"}) == [
        "road_marker",
        "D 933",
        "6",
        "",
    ]


def test_a_national_reference_gives_the_pr_its_road_found_nearest():
    assert row({"highway": "milestone", "distance": "4", "nat_ref": "93PR4G"}) == [
        "road_marker",
        "",
        "4",
        "",
    ]
    assert row({"highway": "milestone", "nat_ref": "14PR210DC"})[2] == "210"


def test_a_marker_with_no_number_is_nothing():
    assert marker_kind({"highway": "milestone"}, "Point") is None
    assert marker_kind({"railway": "milestone"}, "Point") is None


def test_railway_points_crossings_and_exits():
    assert row({"railway": "milestone", "railway:position": "412.3"}) == [
        "rail_marker",
        "",
        "412.3",
        "",
    ]
    assert row({"railway": "level_crossing", "ref": "42"}) == [
        "level_crossing",
        "",
        "42",
        "",
    ]
    # A path's crossing too, even unnumbered (found by its line and town).
    assert row({"railway": "crossing"}) == ["level_crossing", "", "", ""]
    exit_ = {"highway": "motorway_junction", "ref": "45", "name": "Porte de Goulaine"}
    assert row(exit_) == ["motorway_exit", "", "45", "Porte de Goulaine"]
    # An exit with neither number nor name can't be asked for.
    assert marker_kind({"highway": "motorway_junction"}, "Point") is None


def test_numbered_roads_and_railways_as_lines():
    assert row({"highway": "motorway", "ref": "A35;E 25"}, "LineString") == [
        "road",
        "A 35",
        "",
        "",
    ]
    assert marker_kind({"highway": "tertiary", "ref": "D 21"}, "LineString") == "road"
    assert marker_kind({"highway": "residential", "ref": "D 422"}, "LineString") is None
    assert marker_kind({"highway": "primary"}, "LineString") is None
    line = {"railway": "rail", "ref:FR:SNCF_Reseau": "070000", "name": "LGV Est"}
    assert row(line, "LineString") == ["railway", "070000", "", "LGV Est"]
    # The reference goes on with the track and its kilometres: the line's code alone.
    track = {"railway": "rail", "ref:FR:SNCF_Reseau": "142000,1,V1,0.000,8.047"}
    assert row(track, "LineString")[1] == "142000"


def test_a_road_s_number_written_one_way():
    assert road_number("D422") == "D 422"
    assert road_number("RN 4") == "N 4"
    assert road_number("RD 12") == "D 12"
    assert road_number("d 906b") == "D 906B"
    assert road_number("Rue de la Gare") == ""
    assert road_number("") == ""
