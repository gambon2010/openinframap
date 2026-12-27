"""scripts/extradata/ref_repeaters.py: the REF's page of amateur repeaters."""

import json

import pytest

from extradata import ref_repeaters
from extradata.ref_repeaters import degrees, number, repeater_sites, table_rows

HEADINGS = ["", "indicatif", "station", "commune", "responsable", "état", "Locator", "altitude",
            "bande", "émission", "réception", "mode", "ctccs", "puissance"]  # fmt: skip


def row(callsign: str, state: str = "Actif", **given: str) -> dict[str, str]:
    told = {"indicatif": callsign, "station": "relais", "commune": "LE HOHWALD", "responsable": "F0AAA",
            "état": state, "Locator": "JN38OI12AB", "altitude": "1 099 m", "bande": "2 m",
            "émission": "145,6000 MHz", "réception": "145,0000 MHz", "mode": "FM", "ctccs": "67,0 Hz",
            "puissance": ""}  # fmt: skip
    return {**dict.fromkeys(HEADINGS, ""), **told, **given}


def page(rows: list[dict[str, str]]) -> str:
    cells = ["".join(f"<td><b>{r[h]}</b></td>" for h in HEADINGS) for r in rows]
    heading = "".join(f"<th>{h}</th>" for h in HEADINGS)
    return f"<table><tr><td>1534 stations</td></tr><tr>{heading}</tr><tr>{'</tr><tr>'.join(cells)}</tr></table>"


def test_a_locator_s_middle():
    # Four characters: a square of 2 by 1 degrees; each pair after divides it.
    assert degrees("JN38") == (7.0, 48.5)
    lon, lat = degrees("JN18DU55IX")
    # The Eiffel Tower, the REF's own example.
    assert lon == pytest.approx(2.2945, abs=0.001) and lat == pytest.approx(
        48.858, abs=0.001
    )


def test_numbers_as_the_page_writes_them():
    assert number("1 267,0000 MHz") == 1267.0
    assert number("-7,600 MHz") == -7.6
    assert number("") is None and number("n.d.") is None


def test_a_place_once_with_what_is_on_the_air_first():
    stopped = row("F5ZAA", "Arret", bande="70 cm")
    (found,) = repeater_sites([stopped, row("F5ZAL"), row("F5ZAL", bande="70 cm")])
    locator, town, altitude, callsigns, active, repeaters, *_ = found
    assert (locator, town, altitude, active) == ("JN38OI12AB", "Le Hohwald", 1099, True)
    assert callsigns == ["F5ZAL", "F5ZAA"]
    first = json.loads(repeaters)[0]
    assert first == {"callsign": "F5ZAL", "active": True, "band": "2 m", "out": 145.6, "in": 145.0,
                     "tone": 67.0, "mode": "FM"}  # fmt: skip
    # Who looks after it isn't kept.
    assert "F0AAA" not in repeaters


def test_a_place_all_stopped_and_one_without_a_place():
    (found,) = repeater_sites([row("F5ZAA", "Arret"), row("F5ZBB", Locator="?")])
    assert found[4] is False


def test_the_page_read_by_its_headings(monkeypatch):
    monkeypatch.setattr(ref_repeaters, "FEWEST", 1)
    (read,) = table_rows(page([row("F5ZAL")]))
    assert read["indicatif"] == "F5ZAL" and read["altitude"] == "1 099 m"


def test_a_changed_page_stops_the_import():
    with pytest.raises(SystemExit, match="table isn't found"):
        table_rows("<table><tr><td>Bienvenue</td></tr></table>")
    with pytest.raises(SystemExit, match="1 read"):
        table_rows(page([row("F5ZAL")]))
