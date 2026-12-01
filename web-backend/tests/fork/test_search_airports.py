"""search/airports.py: an airport's codes."""

from src.fork.search.airports import CODE, codes_of


def test_its_icao_code_then_its_iata_codes():
    assert codes_of("LFSB", "BSL;MLH;EAP") == ["LFSB", "BSL", "MLH", "EAP"]
    assert codes_of("LFST", None) == ["LFST"]
    assert codes_of(None, "SXB") == ["SXB"]


def test_three_or_four_letters_are_looked_up_any_case():
    assert CODE.match("lfst") and CODE.match("SXB")
    assert not CODE.match("LF") and not CODE.match("LFSTX") and not CODE.match("LF5T")
