"""search/officers.py: how a query reads as a person's name (and a town), how a person
is written, a result's shape."""

import datetime

from src.fork.search.officers import person_name, readings, result


def test_all_the_words_a_name_the_last_one_still_being_typed():
    assert readings("Jean Mart")[0] == {"name": "jean & mart:*", "town": "", "words": ["jean", "mart"]}


def test_the_last_or_the_first_word_may_be_the_town():
    found = readings("jean martin molsheim")
    assert [(reading["name"], reading["town"]) for reading in found] == [
        ("jean & martin & molsheim:*", ""),
        ("jean & martin", "molsheim%"),
        ("martin & molsheim", "jean%"),
    ]


def test_a_name_alone_is_read_still_being_typed_and_whole_without_a_town():
    found = [(reading["name"], reading["town"]) for reading in readings("martin")]
    assert found == [("martin:*", ""), ("martin", "")]


def test_accents_and_punctuation_as_the_index_reads_them():
    assert readings("Hélène D'Arc")[0]["name"] == "helene & d & arc:*"


def test_too_short_a_name_searches_nothing():
    assert readings("ab") == []
    # "ab" is too short both as a name and as a town: only the whole query is a name.
    assert [reading["name"] for reading in readings("ab molsheim")] == ["ab & molsheim:*"]


def test_a_person_by_their_first_first_name_and_last_name():
    assert person_name("MARTIN", None, "JEAN PAUL") == "Jean MARTIN"
    assert person_name("OFFERLE", None, "JEAN-MARTIN LUC") == "Jean-Martin OFFERLE"


def test_a_used_name_first_the_registered_one_after():
    assert person_name("DURAND", "DUPONT", "MARIE") == "Marie DUPONT (DURAND)"


def test_no_first_name_the_last_name_alone():
    assert person_name("MARTIN", None, None) == "MARTIN"


PERSON = {
    "id": -4425418209438147371,
    "last_name": "MARTIN",
    "used_name": None,
    "first_names": "JEAN",
    "born": "1964-03",
    "home_town": "Mutzig",
    "match_rank": 1,
}


def company(name: str, role: str) -> dict:
    """A company the person runs, as the query gives it."""
    return {
        "companies_count": 12,
        "role_label": role,
        "siret": 33015351100028,
        "name": name,
        "legal_name": None,
        "activity": "10.71C",
        "activity_label": "Boulangerie",
        "address": "1 RUE DU MARCHE",
        "postcode": "67120",
        "town": "MOLSHEIM",
        "opened": datetime.date(2012, 3, 1),
        "closed": None,
        "head_office": True,
        "workforce": "01",
        "lon": 7.49,
        "lat": 48.54,
        "rough": False,
        "match_rank": 0,
    }


def test_a_person_once_with_the_companies_they_run():
    found = result(PERSON, [company("BOULANGERIE MARTIN", "Gérant"), company("SCI MARTIN", "Associé")])
    assert (found["kind"], found["name"], found["town"]) == ("officer", "Jean MARTIN", "Mutzig")
    assert (found["officer"]["born"], found["officer"]["companies_count"]) == ("1964-03", 12)
    assert found["officer"]["person"] == "-4425418209438147371"
    run = [(one["role"], one["head_office"]["name"]) for one in found["officer"]["companies"]]
    assert run == [("Gérant", "BOULANGERIE MARTIN"), ("Associé", "SCI MARTIN")]


def test_a_person_is_placed_at_their_first_company():
    found = result(PERSON, [company("BOULANGERIE MARTIN", "Gérant")])
    assert found["geometry"]["coordinates"] == [7.49, 48.54]
