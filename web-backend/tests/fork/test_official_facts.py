"""official_facts.py: the sources' values together, an entry as its card has it."""

from datetime import date

from src.fork.official_facts import entry, merged, same_phone


def test_one_number_written_two_ways_is_one_with_both_sources():
    phones = merged(
        [("+33 3 88 11 22 33", "OpenStreetMap"), ("0388112233", "FINESS"), ("0388999999", "FINESS")],
        same_phone,
    )
    assert phones == [
        {"value": "+33 3 88 11 22 33", "sources": ["OpenStreetMap", "FINESS"]},
        {"value": "0388999999", "sources": ["FINESS"]},
    ]


def test_what_nobody_says_is_left_out():
    assert merged([(None, "OpenStreetMap"), ("", "FINESS")], str.strip) == []


def test_an_entry_has_its_address_and_details_but_not_its_hours():
    row = {
        "source": "fr-finess",
        "number": "670000001",
        "kind": "shelter",
        "name": "CADA",
        "address": "1 rue du Port",
        "postcode": "67000",
        "town": "STRASBOURG",
        "opened": date(2001, 2, 3),
        "details": {"places": 30, "opening_hours": "24/7"},
    }
    assert entry(row) == {
        "list": "FINESS",
        "number": "670000001",
        "kind": "shelter",
        "name": "CADA",
        "address": "1 rue du Port, 67000 STRASBOURG",
        "opened": "2001-02-03",
        "places": 30,
    }
