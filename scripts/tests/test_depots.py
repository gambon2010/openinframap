"""The depots' data read and kept (scripts/extradata/depots.py, warehouses.py) and their
public documents (scripts/depot_documents.py), without the network."""

import csv

import pytest
from depot_documents import documents_of, text_of
from extradata import depots
from extradata.depots import numbered_street, read_food_sites
from extradata.warehouses import warehouses_in


def record(**more) -> dict:
    return {
        "codeAIOT": "0006518210",
        "raisonSociale": "PROLOGIS  FRANCE\nXCIX",
        "siret": "492868724 00013",
        "etatActivite": "En exploitation avec titre",
        "longitude": 2.6,
        "latitude": 48.6,
        "rubriques": [rubrique("1510", "69000.0"), rubrique("1510", "240000.0"), rubrique("2925", "50", "kW")],
    } | more  # fmt: skip


def rubrique(number: str, quantity: str, unit: str = "m3") -> dict:
    return {"numeroRubrique": number, "quantiteTotale": quantity, "unite": unit}


def test_a_warehouse_its_largest_volume_and_all_it_may_do():
    (found,) = warehouses_in([record()])
    assert (found.name, found.siret) == ("PROLOGIS FRANCE XCIX", 49286872400013)
    assert (found.volume, found.rubriques) == (240000, ("1510", "2925"))


def test_only_operating_sites_with_a_warehouse():
    closed = record(etatActivite="En cessation d'activité")
    quarry = record(rubriques=[rubrique("2510", "1000", "t")])
    assert warehouses_in([closed, quarry]) == ()


@pytest.mark.parametrize(
    ("lines", "expected"),
    [
        ({"adresse1": "133 Rue Léon faucher"}, ("133", "FAUCHER")),
        ({"adresse1": "ZAC du Parc", "adresse2": "12 bis av. de l'Europe"}, ("12", "EUROPE")),
        ({"adresse1": "ZI Nord"}, (None, None)),
    ],
)  # fmt: skip
def test_the_numbered_street_of_an_address(lines, expected):
    assert numbered_street(lines) == expected


def food_list(path, rows: list[list[str]], columns: list[str] | None = None):
    with path.open("w", encoding="utf-8", newline="") as file:
        writer = csv.writer(file)
        writer.writerow(columns or [depots.APPROVAL, depots.SIRET, depots.NAME, depots.ACTIVITIES])  # fmt: skip
        writer.writerows(rows)
    return path


def test_the_food_sites_with_a_siret(tmp_path, monkeypatch):
    monkeypatch.setattr(depots, "FEWEST_FOOD_SITES", 1)
    rows = [
        ["01.024.001", "50050951800030", "MUTUAL LOGISTICS ", "0(CS)"],
        ["01.024.002", "", "NO SIRET", "IX(PP)"],
    ]
    found = read_food_sites(food_list(tmp_path / "list.csv", rows))
    assert found == [("01.024.001", 50050951800030, "MUTUAL LOGISTICS", "0(CS)")]


def test_a_food_list_that_changed_stops_the_import(tmp_path):
    with pytest.raises(SystemExit):
        read_food_sites(food_list(tmp_path / "other.csv", [], ["Something", "else"]))
    with pytest.raises(SystemExit):
        read_food_sites(food_list(tmp_path / "short.csv", []))


def test_a_site_s_documents_the_newest_first_those_with_a_file():
    file = {"urlFichier": "https://x/1", "typeFichier": "Rapport", "nomFichier": "a"}
    order = {"urlFichier": "https://x/2", "dateFichier": "2024-05-29"}
    found = documents_of(
        {
            "inspections": [
                {"dateInspection": "2023-07-10", "fichierInspection": file},
                {"dateInspection": "2025-01-01", "fichierInspection": None},
            ],
            "documentsHorsInspection": [order],
        }
    )
    assert [document.url for document in found] == ["https://x/2", "https://x/1"]


def test_a_file_that_isn_t_a_pdf_has_no_text(tmp_path):
    page = tmp_path / "document.pdf"
    page.write_bytes(b"<html>Not found</html>")
    assert text_of(page) == ("nothing", "")
