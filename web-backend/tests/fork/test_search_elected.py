"""search/elected.py: how a query reads as an office and a commune, a result's shape
and where it ranks."""

import datetime

from src.fork.search.elected import COUNCIL, DEPUTY_MAYORS, MAYOR, office_query, result
from src.fork.search.ranking import result_tier


def test_an_office_and_a_commune():
    assert office_query("Maire de Molsheim") == (MAYOR, {"place": "molsheim", "code": ""})
    assert office_query("maire molsheim") == (MAYOR, {"place": "molsheim", "code": ""})


def test_the_words_between_left_out():
    assert office_query("adjoints au maire de Molsheim") == (
        DEPUTY_MAYORS,
        {"place": "molsheim", "code": ""},
    )
    assert office_query("conseil municipal du Mans")[1]["place"] == "mans"


def test_the_commune_compared_without_its_article_or_punctuation():
    # As oim_commune_key (schema/fork/search-places.sql) writes the communes' names.
    assert office_query("maire de La Rochelle")[1]["place"] == "rochelle"
    assert office_query("maire de L'Isle-Adam")[1]["place"] == "isle adam"
    assert office_query("élus de Sélestat") == (COUNCIL, {"place": "selestat", "code": ""})


def test_a_commune_by_its_insee_code():
    assert office_query("maire 67300") == (MAYOR, {"place": "", "code": "67300"})
    assert office_query("maire 2A004")[1]["code"] == "2A004"


def test_no_office_or_no_commune_reads_as_a_name():
    assert office_query("molsheim") is None
    assert office_query("maire") is None
    assert office_query("maire de") is None
    # Still too short a start of a commune's name to look up.
    assert office_query("maire de mo") is None


def found(**more) -> dict:
    return {
        "kind": "cm",
        "office": "Maire",
        "commune": "67300",
        "area_name": "Molsheim",
        "last_name": "FURST",
        "first_name": "Laurent",
        "born": datetime.date(1965, 5, 19),
        "label": "LDVC",
        "label_text": "Divers centre",
        "list_name": "Molsheim Ensemble",
        "list_votes_pct": 65.58,
        "town": "Molsheim",
        "lon": 7.4925,
        "lat": 48.5423,
        "match_rank": 0,
        "person": "5f1e…",
    } | more


def test_a_result_the_person_at_their_town_hall():
    row = result(found())
    assert (row["kind"], row["name"], row["subtype"], row["town"]) == (
        "elected",
        "Laurent FURST",
        "Maire",
        "Molsheim",
    )
    assert row["geometry"]["coordinates"] == [7.4925, 48.5423]
    assert row["elected"] == {
        "person": "5f1e…",
        "kind": "cm",
        "area": "Molsheim",
        "label": "Divers centre",
        "label_code": "LDVC",
        "list_name": "Molsheim Ensemble",
        "list_votes_pct": 65.58,
        "born": "1965",
    }


def test_only_the_year_of_birth_is_given():
    assert result(found(born=None))["elected"]["born"] is None


def test_elected_officials_rank_with_the_big_places():
    # "maire de molsheim" asks for one person: above a street or a shop of that name.
    assert result_tier(result(found())) == 0
