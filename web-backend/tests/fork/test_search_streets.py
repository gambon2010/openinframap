"""search/streets.py and communes.py: streets, waters and peaks; communes by code and
postcode, neighbourhoods by name and code."""

from src.fork.search import communes, ranking, streets


def test_a_street_and_its_town_each_word_starts_a_word():
    assert streets.all_words_in_town(["rue", "gare", "molsheim"]) == (
        "name_town ~ :word0 AND name_town ~ :word1 AND name_town ~ :word2"
    )
    # One word alone is a name (matched by name).
    assert streets.all_words_in_town(["rhin"]) == "FALSE"


def street_row(**given) -> dict:
    row = {
        "name": "Rue de la Gare",
        "kind": "street",
        "subtype": "residential",
        "town": "Molsheim",
        "detail": None,
        "landmark_size": None,
        "geometry": '{"type": "Point", "coordinates": [7.49, 48.54]}',
        "west": 7.48,
        "south": 48.53,
        "east": 7.50,
        "north": 48.55,
        "match_rank": 0,
    }
    return {**row, **given}


def test_a_street_result_carries_the_extent_the_map_fits():
    found = streets.result(street_row())
    assert (found["kind"], found["town"]) == ("street", "Molsheim")
    assert found["extent"] == [7.48, 48.53, 7.50, 48.55]


def test_a_peak_is_a_point_with_no_extent_and_its_altitude():
    peak = street_row(kind="peak", name="Barre des Écrins", detail="4102", west=None, south=None,
                      east=None, north=None)  # fmt: skip
    found = streets.result(peak)
    assert found["extent"] is None and found["detail"] == "4102"
    # A street of one piece of no length: a point too.
    assert streets.extent(street_row(east=7.48, north=48.53)) is None


def queries_for(query: str) -> list[str]:
    """Which of communes.py's lookups a query runs."""
    by_sql = {
        communes.COMMUNE_BY_CODE: "insee",
        communes.COMMUNES_BY_POSTCODE: "postcode",
        communes.NEIGHBOURHOOD_BY_CODE: "neighbourhood code",
        communes.NEIGHBOURHOODS_BY_SHORT_CODES: "short codes",
        communes.NEIGHBOURHOODS_BY_NAME: "neighbourhood name",
    }
    return [by_sql[sql] for sql, _ in communes.lookups(query, 10)]


def test_five_digits_are_looked_up_as_an_insee_code_and_as_a_postcode():
    assert queries_for("67482") == ["insee", "postcode"]


def test_corsica_s_codes_are_insee_codes_not_postcodes():
    assert queries_for("2A004") == ["insee"]
    assert queries_for("2b033") == ["insee"]


def test_a_neighbourhood_by_its_code_or_the_building_numbers_short_codes():
    assert queries_for("6748224") == ["neighbourhood code"]
    assert queries_for("STR-NES") == ["short codes"]
    assert communes.lookups("str-nes", 10)[0][1] == {"commune": "str", "neighbourhood": "nes"}


def test_anything_else_is_a_neighbourhood_s_name():
    assert queries_for("Neudorf") == ["neighbourhood name"]
    # Four digits, six digits: no code.
    assert queries_for("6748") == ["neighbourhood name"]
    assert queries_for("674822") == ["neighbourhood name"]


def test_a_commune_by_code_ranks_with_big_places_a_street_with_small_ones():
    assert ranking.result_tier({"type": "feature", "kind": "postcode"}) == 0
    assert ranking.result_tier({"type": "feature", "kind": "street"}) == 2
    assert ranking.result_tier({"type": "feature", "kind": "power_line"}) == 1


def test_rivers_lakes_and_peaks_rank_with_the_big_places_the_largest_first():
    rhine = {"type": "feature", "kind": "waterway", "subtype": "river", "landmark_size": 960}
    stream = {"type": "feature", "kind": "waterway", "subtype": "stream", "landmark_size": None}
    lake = {"type": "feature", "kind": "water", "subtype": "lake", "landmark_size": 120}
    mont_blanc = {"type": "feature", "kind": "peak", "landmark_size": 4807}
    assert [ranking.result_tier(r) for r in (rhine, stream, lake, mont_blanc)] == [0, 2, 0, 0]
    assert ranking.sort_key(mont_blanc) == 4807
    assert ranking.sort_key(stream) == 0
