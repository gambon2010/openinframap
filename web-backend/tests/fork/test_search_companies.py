"""search/companies.py: what a query asks of the companies, and where they rank."""

from src.fork.search.companies import numbers_between, query_words
from src.fork.search.ranking import result_tier


def test_the_words_whole_the_last_one_a_prefix_accents_left_out():
    words = query_words("Boulangerie Pâtisserie molsh")
    assert words is not None
    assert words["words"] == "boulangerie & patisserie & molsh:*"


def test_one_of_the_words_must_be_in_a_name():
    words = query_words("paul molsheim")
    assert words is not None and words["any_word"] == "paul | molsheim:*"


def test_a_short_last_word_is_whole():
    # "56:*" or "la:*" match millions: whole words.
    words = query_words("paul 56")
    assert words is not None and words["words"] == "paul & 56"
    words = query_words("boulangerie mol")
    assert words is not None and words["words"] == "boulangerie & mol:*"


def test_punctuation_splits_words_as_the_index_does():
    words = query_words("L'Épi d'or")
    assert words is not None
    assert words["words"] == "l & epi & d & or"


def test_too_short_a_query_searches_nothing():
    assert query_words("ab") is None
    assert query_words("  ") is None
    assert query_words("abc") is not None


def test_a_siret_is_one_establishment_a_siren_all_its_company_s():
    assert numbers_between("33015351100028") == {"first": 33015351100028, "last": 33015351100028}
    assert numbers_between("330153511") == {"first": 33015351100000, "last": 33015351199999}


def test_closed_companies_come_after_open_ones_and_points_of_interest():
    open_one = {"type": "feature", "kind": "company", "company": {"closed": None}}
    closed_one = {"type": "feature", "kind": "company", "company": {"closed": "1995-03-01"}}
    poi = {"type": "feature", "kind": "poi"}
    assert result_tier(open_one) == result_tier(poi) < result_tier(closed_one)
