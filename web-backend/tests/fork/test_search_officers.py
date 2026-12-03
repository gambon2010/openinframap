"""search/officers.py: how a query reads as a person's name (and a town), how a person
is written, a result's shape and where it ranks."""

import datetime

from src.fork.search.officers import person_name, readings, result
from src.fork.search.ranking import result_tier


def test_all_the_words_a_name_the_last_one_still_being_typed():
    assert readings("Jean Mart")[0] == {"name": "jean & mart:*", "town": "", "words": ["jean", "mart"]}


def test_the_last_or_the_first_word_may_be_the_town():
    found = readings("jean martin molsheim")
    assert [(reading["name"], reading["town"]) for reading in found] == [
        ("jean & martin & molsheim:*", ""),
        ("jean & martin", "molsheim%"),
        ("martin & molsheim", "jean%"),
    ]


def test_a_name_alone_has_no_town_reading():
    assert [reading["town"] for reading in readings("bourlett")] == [""]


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


def found(closed=None) -> dict:
    return {
        "last_name": "MARTIN",
        "used_name": None,
        "first_names": "JEAN",
        "born": "1964-03",
        "role_label": "Gérant",
        "siret": 33015351100028,
        "name": "BOULANGERIE MARTIN",
        "legal_name": None,
        "activity": "10.71C",
        "activity_label": "Boulangerie",
        "address": "1 RUE DU MARCHE",
        "postcode": "67120",
        "town": "MOLSHEIM",
        "opened": datetime.date(2012, 3, 1),
        "closed": closed,
        "head_office": True,
        "workforce": "01",
        "lon": 7.49,
        "lat": 48.54,
        "match_rank": 1,
    }


def test_a_result_the_person_at_the_head_office_with_its_card():
    row = result(found())
    assert (row["kind"], row["name"], row["subtype"], row["town"]) == (
        "officer",
        "Jean MARTIN",
        "Gérant",
        "MOLSHEIM",
    )
    assert row["geometry"]["coordinates"] == [7.49, 48.54]
    assert row["company"]["siret"] == "33015351100028"
    assert row["officer"] == {
        "company_name": "BOULANGERIE MARTIN",
        "activity": "Boulangerie",
        "born": "1964-03",
    }


def test_officers_rank_with_the_companies_they_run():
    open_one = result(found())
    closed_one = result(found(closed=datetime.date(1995, 6, 30)))
    company = {"type": "feature", "kind": "company", "company": {"closed": None}}
    assert result_tier(open_one) == result_tier(company) < result_tier(closed_one)
