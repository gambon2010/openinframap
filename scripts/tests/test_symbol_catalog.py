"""scripts/make_symbol_catalog.py: codes and names from the MIL-STD-2525 tables."""

import json

from make_symbol_catalog import OUT, sidc, title
from symbol_names import PAA, PAA_RECTANGULAR, RENAMED, as_offered


def row(**values):
    base = {
        "codingscheme": "S",
        "affiliation": "*",
        "battledimension": "G",
        "status": "*",
        "functionid": "UCI---",
    }
    return {**base, **values}


def test_codes():
    assert sidc(row()) == "S*G*UCI---------"[:15]
    assert (
        sidc(row(functionid="IUE---")) == "S*G*IUE---H----"
    )  # installations get the H modifier
    assert sidc(
        row(
            codingscheme="E",
            affiliation="F",
            battledimension="F",
            status="P",
            functionid="A-----",
        )
    ) == ("EFFPA-----H----")
    assert (
        sidc(row(codingscheme="G", battledimension="T", functionid="B-----"))
        == "G*T*B----------"
    )


def test_headers_and_broken_rows_are_skipped():
    assert sidc(row(affiliation="-", functionid="------")) is None
    assert sidc(row(functionid="UCI")) is None
    assert sidc(row(battledimension="")) is None


def test_titles():
    assert title("CIVIL RIOTING") == "Civil rioting"
    assert title("SOF UNIT") == "SOF unit"
    assert title("ARMOUR (TRACKED)") == "Armour (tracked)"
    assert title("UNMANNED AERIAL VEHICLE (UAV)") == "Unmanned aerial vehicle (UAV)"


def test_graphics_left_out_and_renamed():
    assert (
        as_offered("G*F*ACFR-------", "Free fire area (ffa), rectangular", "M") is None
    )
    assert as_offered("G*G*DAE--------", "Engagement area", "A") is None
    assert as_offered("G*F*AKBI-------", "Blue kill box, irregular", "A") == (
        "G*F*AKBI-------",
        "Blue kill box",
        "A",
    )
    assert as_offered("G*T*B----------", "Block", "M") == (
        "G*T*B----------",
        "Block (task)",
        "M",
    )
    assert as_offered(PAA_RECTANGULAR, "Any, rectangular", "M") == PAA


def test_the_catalogue_has_these_names():
    groups = json.loads(OUT.read_text())["groups"]
    names = {symbol[0]: symbol[1] for group in groups for symbol in group["symbols"]}
    assert {code: names.get(code) for code in RENAMED} == RENAMED
