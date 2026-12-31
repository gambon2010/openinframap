"""scripts/extradata/inpi_rne_read.py and inpi_rne.py: the mandates read from INPI's
register's records (the stock's JSON, made-up companies), which are kept, and the stock's
newest file."""

import csv
import json
import re
import zipfile

from extradata.inpi_rne import OFFICERS_STOCK, newest, newest_name
from extradata.inpi_rne_load import COLUMNS
from extradata.inpi_rne_read import in_areas, officers_of, write_officers


def person(
    name="MARTIN", first_names=("JEAN", "PAUL"), born: str | None = "1964-03", **more
) -> dict:
    description = {"nom": name, "prenoms": list(first_names), "dateDeNaissance": born}
    home = {"codeInseeCommune": "67300", "codePostal": "67120", "commune": "Molsheim"}
    return {
        "roleEntreprise": "30",
        "typeDePersonne": "INDIVIDU",
        "actif": True,
        "individu": {
            "descriptionPersonne": description | more,
            "adresseDomicile": home,
        },
    }


def company(siren="784824153", name="MAZARS SAS") -> dict:
    return {
        "roleEntreprise": "71",
        "typeDePersonne": "ENTREPRISE",
        "entreprise": {"siren": siren, "denomination": name},
    }


def record(
    *powers, siren="123456789", kind="personneMorale", commune: str | None = "67300"
) -> dict:
    content = {
        kind: {
            "adresseEntreprise": {"adresse": {"codeInseeCommune": commune}},
            "composition": {"pouvoirs": list(powers)},
        }
    }
    return {
        "updatedAt": "2025-09-30T10:16:01+02:00",
        "formality": {"siren": siren, "content": content},
    }


def values(row: tuple) -> dict:
    return dict(zip(COLUMNS, row))


def test_a_person_s_mandate():
    [row] = officers_of(record(person()))
    assert values(row) == {
        "siren": 123456789,
        "role": "30",
        "since": None,
        "last_name": "MARTIN",
        "used_name": None,
        "first_names": "JEAN PAUL",
        "born": "1964-03",
        "home_commune": "67300",
        "home_postcode": "67120",
        "home_town": "Molsheim",
        "officer_siren": None,
        "officer_name": None,
    }


def test_a_married_name_and_a_start_date_are_kept():
    [row] = officers_of(
        record(person(nomUsage="DUPONT", dateEffetRoleDeclarant="2019-05-01"))
    )
    assert values(row)["used_name"] == "DUPONT"
    assert values(row)["since"] == "2019-05-01"


def test_a_day_of_birth_is_never_kept():
    [row] = officers_of(record(person(born="1964-03-17")))
    assert values(row)["born"] == "1964-03"


def test_no_birth_date_and_an_odd_start_date_give_none():
    [row] = officers_of(record(person(born=None, dateEffetRoleDeclarant="05/2019")))
    assert values(row)["born"] is None
    assert values(row)["since"] is None


def test_a_company_as_officer():
    [row] = officers_of(record(company()))
    assert values(row)["officer_siren"] == 784824153
    assert values(row)["officer_name"] == "MAZARS SAS"
    assert values(row)["last_name"] is None


def test_a_foreign_company_keeps_its_name_only():
    [row] = officers_of(record(company(siren="B 123 456")))
    assert values(row)["officer_siren"] is None
    assert values(row)["officer_name"] == "MAZARS SAS"


def test_an_ended_mandate_and_one_with_no_one_are_left_out():
    ended = person() | {"actif": False}
    nobody = {"roleEntreprise": "30", "typeDePersonne": "INDIVIDU"}
    assert list(officers_of(record(ended, nobody))) == []


def test_a_farm_run_as_a_company_has_officers_too():
    assert len(list(officers_of(record(person(), kind="exploitation")))) == 1


def sole_trader(published: str = "O", **more) -> dict:
    """A sole trader's record: the person is the business."""
    owner = person(**more)["individu"]
    business = {
        "adresseEntreprise": {"adresse": {"codeInseeCommune": "67300"}},
        "identite": {"entrepreneur": owner},
    }
    return {
        "updatedAt": "2025-09-30T10:16:01+02:00",
        "formality": {
            "siren": "123456789",
            "diffusionINSEE": published,
            "content": {"personnePhysique": business},
        },
    }


def test_a_sole_trader_runs_their_own_business():
    [row] = officers_of(sole_trader())
    trader = values(row)
    assert (trader["siren"], trader["role"]) == (123456789, "EI")
    assert (trader["last_name"], trader["home_commune"]) == ("MARTIN", "67300")
    assert in_areas(sole_trader(), ["67"])


def test_a_sole_trader_who_asked_not_to_be_published_is_left_out():
    assert list(officers_of(sole_trader(published="N"))) == []
    assert list(officers_of(sole_trader(published="P"))) == []


def test_companies_are_kept_by_their_commune_s_departement():
    assert in_areas(record(commune="67300"), ["67"])
    assert in_areas(record(commune="2A004"), ["2A"])
    assert in_areas(record(commune="97411"), ["974"])
    assert not in_areas(record(commune="68066"), ["67"])
    assert not in_areas(record(commune=None), ["67"])


def test_nothing_kept_before_the_first_download(tmp_path):
    """The bug: a new computer, without the folder, couldn't list the extra data."""
    assert newest(tmp_path / "fr-inpi-rne", OFFICERS_STOCK) is None


def test_the_newest_stock_is_chosen():
    names = [
        "readme.txt",
        "stock_RNE_formalites_NIVEAU1_20250926_1000.zip",
        "stock_RNE_formalites_NIVEAU1_20260304_1400.zip",
        "stock_RNE_comptes_annuels_NIVEAU1_20260320_1400.zip",
        "stock_RNE_formalites_NIVEAU1_20260401_1400.zip.part",
    ]
    assert (
        newest_name(names, OFFICERS_STOCK)
        == "stock_RNE_formalites_NIVEAU1_20260304_1400.zip"
    )
    assert newest_name(["readme.txt"], OFFICERS_STOCK) is None


def test_the_stock_s_files_are_read_into_one_csv(tmp_path):
    stock = tmp_path / "stock.zip"
    with zipfile.ZipFile(stock, "w") as archive:
        archive.writestr("stock_000001.json", json.dumps([record(person())]))
        archive.writestr(
            "stock_000002.json",
            json.dumps(
                [
                    record(company(), siren="987654321"),
                    record(person(), commune="68066"),
                ]
            ),
        )
    out = tmp_path / "officers.csv"
    assert write_officers(stock, out, ["67"]) == 2
    rows = list(csv.reader(out.open()))
    assert [row[0] for row in rows] == ["123456789", "987654321"]
    # COLUMNS, then the record's date (the latest record of a company filed twice wins).
    assert len(rows[0]) == len(COLUMNS) + 1
    assert re.match(r"^2025-09-30", rows[0][-1])
