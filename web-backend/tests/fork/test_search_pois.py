"""search/pois.py: points of interest found by name, name and town, kind and town."""

from src.fork.search import pois


def test_several_words_each_start_a_word_of_the_column():
    assert pois.all_words_in("kind_town", ["boulangerie", "molsheim"]) == (
        "kind_town ~ :word0 AND kind_town ~ :word1"
    )
    # One word alone is a name (matched by name).
    assert pois.all_words_in("kind_town", ["paul"]) == "FALSE"


def test_a_result_with_its_cards_details_those_given():
    row = {
        "name": "Paul",
        "what": "bakery",
        "kind_word": "boulangerie",
        "town": "Molsheim",
        "building": None,
        "floor": None,
        "address": "12 rue du Marché, 67120 Molsheim",
        "opening_hours": "Mo-Sa 07:00-19:00",
        "phone": None,
        "website": "",
        "geometry": '{"type": "Point", "coordinates": [7.49, 48.54]}',
        "match_rank": 0,
    }
    found = pois.result(row)
    assert (found["kind"], found["subtype"], found["town"]) == ("poi", "boulangerie", "Molsheim")
    assert found["details"] == {
        "address": "12 rue du Marché, 67120 Molsheim",
        "opening_hours": "Mo-Sa 07:00-19:00",
    }


def test_its_kind_as_osm_says_without_a_word():
    row = {"name": "X", "what": "zoo", "kind_word": None, "town": None, "building": None, "floor": None,
           "address": None, "opening_hours": None, "phone": None, "website": None,
           "geometry": '{"type": "Point", "coordinates": [0, 0]}', "match_rank": 2}  # fmt: skip
    assert pois.result(row)["subtype"] == "zoo"
