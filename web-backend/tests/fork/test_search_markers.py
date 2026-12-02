"""search/markers.py: distance markers, exits, kilometre points and level crossings
asked for, however written."""

from src.fork.search.markers import MarkerQuery, condition_and_params, label, parse


def test_a_distance_marker_road_first_or_pr_first():
    for query in ("D422 PR12", "D 422 PR 12", "d422, pr 12", "PR 12 D422", "pr12 RD 422"):
        asked = parse(query)
        assert asked is not None and asked.kind == "road_marker" and asked.number == "12"
    assert parse("PR 12 RN 4") == MarkerQuery("road_marker", "12", "rn 4")


def test_a_motorway_exit_in_french_or_english():
    assert parse("sortie 4 A35") == MarkerQuery("motorway_exit", "4", "a35")
    assert parse("A 35 exit 4") == MarkerQuery("motorway_exit", "4", "a 35")
    assert parse("échangeur 22b A4") == MarkerQuery("motorway_exit", "22b", "a4")


def test_a_kilometre_point_and_a_level_crossing_with_their_line_or_town():
    assert parse("PK 412,3") == MarkerQuery("rail_marker", "412.3")
    assert parse("pk 412 strasbourg") == MarkerQuery("rail_marker", "412", words=["strasbourg"])
    assert parse("PN 42 Molsheim") == MarkerQuery("level_crossing", "42", words=["molsheim"])


def test_other_queries_are_not_these():
    assert parse("rue de la gare") is None
    assert parse("D422") is None
    assert parse("12 rue de la gare") is None


def test_a_kilometre_point_typed_whole_reaches_the_kilometre_with_decimals_a_tenth():
    _, whole = condition_and_params(MarkerQuery("rail_marker", "412"))
    assert (whole["value"], whole["value_end"]) == (412.0, 413.0)
    _, tenth = condition_and_params(MarkerQuery("rail_marker", "412.3"))
    assert round(tenth["value_end"] - tenth["value"], 3) == 0.1


def test_the_words_after_a_pn_must_each_be_there():
    condition, params = condition_and_params(MarkerQuery("level_crossing", "42", words=["molsheim"]))
    assert "words ~ :word0" in condition and params["word0"] == r"\mmolsheim"


def test_each_kind_s_label():
    row = {"kind": "road_marker", "road": "D 422", "number": "12", "name": None}
    assert label(row) == "D 422 · PR 12"
    row = {"kind": "motorway_exit", "road": "A 35", "number": "4", "name": "Porte de Goulaine"}
    assert label(row) == "A 35 · exit 4 (Porte de Goulaine)"
    assert label({**row, "road": None, "name": None}) == "exit 4"
    assert label({"kind": "rail_marker", "number": "412.3"}) == "PK 412.3"
    assert label({"kind": "level_crossing", "number": "42"}) == "PN 42"
