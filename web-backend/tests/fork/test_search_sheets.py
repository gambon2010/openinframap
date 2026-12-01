"""search/sheets.py: IGN's 1:25 000 sheets asked for by number or title."""

from src.fork.search.sheets import parse


def test_a_number_with_or_without_its_zeros():
    for query in ("097_028", "97 28", "97-28", "097.028"):
        asked = parse(query)
        assert asked is not None and asked.params == {"row": 97, "column": 28}


def test_an_overseas_number_s_four_digit_column():
    asked = parse("975_0102")
    assert asked is not None and asked.params == {"row": 975, "column": 102}


def test_a_title_after_a_word_for_a_map_accents_left_out():
    asked = parse("Carte Sélestat")
    assert asked is not None and asked.params == {"title": "selestat%"}
    asked = parse("top25 molsheim")
    assert asked is not None and asked.params == {"title": "molsheim%"}


def test_a_town_alone_or_other_numbers_are_not_sheets():
    assert parse("molsheim") is None
    assert parse("67000") is None
    assert parse("12 rue de la gare") is None
