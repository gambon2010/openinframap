"""scripts/extradata/postcodes.py: French communes' postcodes from La Poste's file."""

from extradata.postcodes import postcode_pairs


def test_a_commune_with_several_postcodes_and_the_header_left_out():
    rows = [
        [
            "#Code_commune_INSEE",
            "Nom_de_la_commune",
            "Code_postal",
            "Libellé",
            "Ligne_5",
        ],
        ["67482", "STRASBOURG", "67000", "STRASBOURG", ""],
        ["67482", "STRASBOURG", "67100", "STRASBOURG", ""],
        # A lieu-dit's row (Ligne_5) repeats its commune's postcode: one pair.
        ["67482", "STRASBOURG", "67100", "STRASBOURG", "NEUDORF"],
    ]
    assert postcode_pairs(rows) == {("67482", "67000"), ("67482", "67100")}


def test_an_arrondissement_keeps_its_own_code():
    rows = [["75101", "PARIS 01", "75001", "PARIS", ""]]
    assert postcode_pairs(rows) == {("75101", "75001")}
