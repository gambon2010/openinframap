"""search/addresses.py: an address read from a query."""

from src.fork.search.addresses import AddressQuery, parse


def test_a_number_and_a_street():
    assert parse("12 rue de la Gare") == AddressQuery(12, "", ["rue", "de", "la", "gare"])


def test_the_town_or_postcode_are_words_like_the_street_s():
    assert parse("12 rue de la gare 67120") == AddressQuery(12, "", ["rue", "de", "la", "gare", "67120"])
    assert parse("3, Avenue Foch, Sélestat") == AddressQuery(3, "", ["avenue", "foch", "selestat"])


def test_a_suffix_written_out_or_a_letter_joined_or_apart():
    assert parse("12 bis rue de la gare") == AddressQuery(12, "bis", ["rue", "de", "la", "gare"])
    assert parse("12B rue de la gare") == AddressQuery(12, "b", ["rue", "de", "la", "gare"])
    assert parse("12 b rue de la gare") == AddressQuery(12, "b", ["rue", "de", "la", "gare"])


def test_a_letter_starting_a_word_is_the_street_s():
    assert parse("12 rue") == AddressQuery(12, "", ["rue"])
    assert parse("1 bisontine") == AddressQuery(1, "", ["bisontine"])
    # Typed so far, "12 bis" may be 12 Rue Bisson's start: the street's word too.
    assert parse("12 bis") == AddressQuery(12, "", ["bis"])


def test_not_an_address():
    assert parse("rue de la gare") is None
    assert parse("12") is None


def test_a_number_with_an_ordinal_s_ending_is_not_an_address():
    assert parse("2e REP") is None
    assert parse("1er RPIMa") is None
    assert parse("3eme arrondissement") is None
    # A suffix "e" written apart is an address's.
    assert parse("12 e rue de la gare") == AddressQuery(12, "e", ["rue", "de", "la", "gare"])


def test_a_street_of_short_words_only_is_not_searched():
    # Its index can't help: every street would be read.
    assert parse("93 56") is None
    assert parse("12 r") is None
