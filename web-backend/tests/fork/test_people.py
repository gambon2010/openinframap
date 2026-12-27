"""people.py: how a person is written, their number."""

from src.fork.people import person_name, person_number


def test_a_person_by_their_first_first_name_and_last_name():
    assert person_name("MARTIN", None, "JEAN PAUL") == "Jean MARTIN"
    assert person_name("OFFERLE", None, "JEAN-MARTIN LUC") == "Jean-Martin OFFERLE"


def test_a_used_name_first_the_registered_one_after():
    assert person_name("DURAND", "DUPONT", "MARIE") == "Marie DUPONT (DURAND)"
    # Many are registered with the same one twice.
    assert person_name("MARTIN", "Martin", "PAUL") == "Paul MARTIN"


def test_no_first_name_the_last_name_alone():
    assert person_name("MARTIN", None, None) == "MARTIN"


def test_a_person_s_number_in_the_address():
    assert person_number("-9223372036854775808") == -(2**63)
    assert person_number("9223372036854775808") is None  # more than 64 bits
    assert person_number("5f1e") is None
