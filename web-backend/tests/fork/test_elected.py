"""elected.py: a commune's council and a person's mandates as their cards show them
(rows as the queries give them, made-up people)."""

import datetime

from src.fork.elected import council_list, council_member, person_card, person_number


def test_a_list_that_won_seats():
    row = {
        "list_name": "Molsheim Ensemble",
        "label": "LDVC",
        "label_text": "Divers centre",
        "list_votes_pct": 65.58,
        "seats": 23,
        "elected_round": 1,
    }
    assert council_list(row) == {
        "name": "Molsheim Ensemble",
        "label": "Divers centre",
        "label_code": "LDVC",
        "votes_pct": 65.58,
        "seats": 23,
        "round": 1,
    }


def test_a_council_member_with_their_offices_and_the_year_they_were_born():
    row = {
        "person": "-6130219887542",
        "last_name": "FURST",
        "first_name": "Laurent",
        "born": datetime.date(1965, 5, 19),
        "offices": ["Maire", "Maire délégué"],
        "list_name": "Molsheim Ensemble",
    }
    assert council_member(row) == {
        "person": "-6130219887542",
        "name": "Laurent FURST",
        "offices": ["Maire", "Maire délégué"],
        "list_name": "Molsheim Ensemble",
        "born": "1965",
    }


def test_a_councillor_without_an_office():
    row = {
        "person": "8123",
        "last_name": "MARTIN",
        "first_name": "Anne",
        "born": None,
        "offices": None,
        "list_name": None,
    }
    found = council_member(row)
    assert (found["offices"], found["born"]) == ([], None)


def mandate(kind: str, **more) -> dict:
    return {
        "kind": kind,
        "office": None,
        "area_name": "Molsheim",
        "area_code": "67300",
        "town": "Molsheim",
        "mandate_since": datetime.date(2026, 3, 15),
        "office_since": None,
        "label": None,
        "label_text": None,
        "list_name": None,
        "list_votes_pct": None,
        "elected_round": None,
        "last_name": "FURST",
        "first_name": "Laurent",
        "born": datetime.date(1965, 5, 19),
        "profession": "Cadre de la fonction publique",
    } | more


def test_a_person_s_mandates_their_commune_s_first():
    rows = [
        mandate("epci", office="Président du conseil communautaire", area_name="Cc De Molsheim-Mutzig"),
        mandate("cd", area_name="Molsheim", area_code="6713", town=None),
        mandate("cm", office="Maire", office_since=datetime.date(2026, 3, 22), list_name="Molsheim Ensemble"),
    ]
    card = person_card(rows)
    assert (card["name"], card["born"], card["profession"]) == (
        "Laurent FURST",
        "1965",
        "Cadre de la fonction publique",
    )
    assert [found["kind"] for found in card["mandates"]] == ["cm", "epci", "cd"]


def test_a_mandate_since_its_office_began_else_the_mandate():
    rows = [mandate("cm", office="Maire", office_since=datetime.date(2026, 3, 22)), mandate("epci")]
    assert [found["since"] for found in person_card(rows)["mandates"]] == ["2026-03-22", "2026-03-15"]


def test_a_mandate_with_its_list():
    rows = [
        mandate(
            "cm",
            label="LDVC",
            label_text="Divers centre",
            list_name="Molsheim Ensemble",
            list_votes_pct=65.58,
            elected_round=1,
        )
    ]
    assert person_card(rows)["mandates"][0]["list"] == {
        "name": "Molsheim Ensemble",
        "label": "Divers centre",
        "label_code": "LDVC",
        "votes_pct": 65.58,
        "round": 1,
    }


def test_a_mandate_without_a_list_has_none():
    assert person_card([mandate("cd")])["mandates"][0]["list"] is None


def test_no_mandates_no_card():
    assert person_card([]) is None


def test_a_person_s_number_in_the_address():
    assert person_number("-9223372036854775808") == -(2**63)
    assert person_number("9223372036854775808") is None  # more than 64 bits
    assert person_number("5f1e") is None
