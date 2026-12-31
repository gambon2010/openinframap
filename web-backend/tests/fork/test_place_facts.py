"""place_facts.py: a register's entry as a place's card has it."""

from src.fork.place_facts import installation


def test_an_entry_reads_as_its_dots_tile():
    entry = installation(
        "COVED", {"aiot": "0005", "regime": "Autorisation", "activities": ["Tri", "Transit"]}
    )
    assert entry == {
        "name": "COVED",
        "aiot": "0005",
        "regime": "Autorisation",
        "activities": "Tri; Transit",
    }


def test_an_entry_without_activities():
    assert installation(None, {"aiot": "7"})["activities"] == ""
