"""scripts/extradata/sirene.py: the establishments kept from SIRENE's three files, and
how each is named; on small Parquet files written by DuckDB (no database)."""

import csv
from pathlib import Path

import duckdb
import pytest

from extradata.sirene import write_establishments

# The columns the join reads, per file, and made-up rows: (siren, siret's end, ...).
ESTABLISHMENT_COLUMNS = [
    "siren",
    "siret",
    "enseigne1Etablissement",
    "denominationUsuelleEtablissement",
    "nomenclatureActivitePrincipaleEtablissement",
    "activitePrincipaleEtablissement",
    "numeroVoieEtablissement",
    "indiceRepetitionEtablissement",
    "typeVoieEtablissement",
    "libelleVoieEtablissement",
    "codePostalEtablissement",
    "libelleCommuneEtablissement",
    "codeCommuneEtablissement",
    "dateCreationEtablissement",
    "dateDebut",
    "etatAdministratifEtablissement",
    "etablissementSiege",
    "trancheEffectifsEtablissement",
]
COMPANY_COLUMNS = [
    "siren",
    "denominationUniteLegale",
    "denominationUsuelle1UniteLegale",
    "prenomUsuelUniteLegale",
    "prenom1UniteLegale",
    "nomUsageUniteLegale",
    "nomUniteLegale",
    "categorieJuridiqueUniteLegale",
    "categorieEntreprise",
]


def establishment(
    siret: str, sign: str | None = None, commune: str = "67300", **more
) -> dict:
    row: dict = dict.fromkeys(ESTABLISHMENT_COLUMNS)
    row |= {
        "siren": siret[:9],
        "siret": siret,
        "enseigne1Etablissement": sign,
        "nomenclatureActivitePrincipaleEtablissement": "NAFRev2",
        "activitePrincipaleEtablissement": "10.71C",
        "numeroVoieEtablissement": "12",
        "typeVoieEtablissement": "RUE",
        "libelleVoieEtablissement": "DE LA GARE",
        "codePostalEtablissement": "67120",
        "libelleCommuneEtablissement": "MOLSHEIM",
        "codeCommuneEtablissement": commune,
        "dateCreationEtablissement": "2012-03-01",
        "dateDebut": "2012-03-01",
        "etatAdministratifEtablissement": "A",
        "etablissementSiege": True,
        "trancheEffectifsEtablissement": "NN",
    }
    return row | more


ESTABLISHMENTS = [
    # A bakery with a sign of its own, its company named otherwise.
    establishment("11111111100011", sign="BOULANGERIE PAUL"),
    # The same company's other establishment, no sign: the company's name.
    establishment(
        "11111111100029",
        etatAdministratifEtablissement="F",
        dateDebut="1995-06-30",
        nomenclatureActivitePrincipaleEtablissement="NAF1993",
        activitePrincipaleEtablissement="158C",
    ),
    # A sole trader: the person's first and last name.
    establishment("22222222200012"),
    # Its names not published.
    establishment("33333333300013"),
    # In Corsica (2A), and in a département not asked for.
    establishment("44444444400014", sign="U PAESE", commune="2A004"),
    establishment("55555555500015", sign="AILLEURS", commune="75056"),
    # No position.
    establishment("66666666600016", sign="NULLE PART"),
]
COMPANIES = [
    {
        "siren": "111111111",
        "denominationUniteLegale": "HOLDING PAUL SAS",
        "categorieJuridiqueUniteLegale": "5710",
        "categorieEntreprise": "PME",
    },
    {
        "siren": "222222222",
        "prenom1UniteLegale": "JEAN",
        "prenomUsuelUniteLegale": "JEANNOT",
        "nomUniteLegale": "MARTIN",
    },
    {"siren": "333333333", "denominationUniteLegale": "[ND]"},
    {"siren": "444444444", "denominationUniteLegale": "PAESE SARL"},
    {"siren": "555555555", "denominationUniteLegale": "AILLEURS SA"},
    {"siren": "666666666", "denominationUniteLegale": "NULLE PART SA"},
]


@pytest.fixture(scope="module")
def kept(tmp_path_factory) -> dict[str, list[str]]:
    """The establishments written for the Bas-Rhin and Corse-du-Sud, by SIRET."""
    folder = tmp_path_factory.mktemp("sirene")
    write_parquet(
        folder / "establishments.parquet", ESTABLISHMENT_COLUMNS, ESTABLISHMENTS
    )
    write_parquet(folder / "companies.parquet", COMPANY_COLUMNS, COMPANIES)
    positions = [
        {
            "siret": row["siret"],
            "x_longitude": 7.49,
            "y_latitude": 48.54,
            # The second bakery's street wasn't found.
            "qualite_xy": "33" if row["siret"] == "11111111100029" else "11",
        }
        for row in ESTABLISHMENTS
        if row["siret"] != "66666666600016"
    ]
    write_parquet(
        folder / "positions.parquet",
        ["siret", "x_longitude", "y_latitude", "qualite_xy"],
        positions,
    )
    out = folder / "out.csv"
    written = write_establishments(folder, out, "fr-sirene", ["67", "2A"])
    with out.open() as f:
        rows = {row[0]: row for row in csv.reader(f)}
    assert written == len(rows)
    return rows


def write_parquet(path: Path, columns: list[str], rows: list[dict]) -> None:
    """Rows into a Parquet file of text columns (a boolean for the head office)."""
    types = {
        name: ("BOOLEAN" if name == "etablissementSiege" else "VARCHAR")
        for name in columns
    }
    with duckdb.connect() as db:
        db.execute(
            f"CREATE TABLE t ({', '.join(f'{name} {kind}' for name, kind in types.items())})"
        )
        for row in rows:
            db.execute(
                f"INSERT INTO t VALUES ({', '.join('?' for _ in columns)})",
                [row.get(name) for name in columns],
            )
        db.execute(f"COPY t TO '{path}' (FORMAT parquet)")


def test_named_by_its_sign_its_company_named_beside(kept):
    row = kept["11111111100011"]
    assert row[2:4] == ["BOULANGERIE PAUL", "HOLDING PAUL SAS"]


def test_no_sign_its_company_s_name_not_repeated(kept):
    assert kept["11111111100029"][2:4] == ["HOLDING PAUL SAS", ""]


def test_a_sole_trader_by_the_name_they_use(kept):
    assert kept["22222222200012"][2] == "JEANNOT MARTIN"


def test_unpublished_names_elsewhere_and_unplaced_left_out(kept):
    assert set(kept) == {
        "11111111100011",
        "11111111100029",
        "22222222200012",
        "44444444400014",
    }


def test_its_address_activity_dates_and_state(kept):
    row = kept["11111111100011"]
    assert row[4:10] == [
        "10.71C",
        "12 RUE DE LA GARE",
        "67120",
        "MOLSHEIM",
        "2012-03-01",
        "",
    ]
    # Its workforce not known ("NN"): none.
    assert row[11] == ""


def test_a_closed_one_dated_its_older_activity_code_left_out(kept):
    row = kept["11111111100029"]
    assert row[4] == "" and row[9] == "1995-06-30"


def test_what_the_filters_read_its_commune_legal_form_and_size(kept):
    assert kept["11111111100011"][14:] == ["67300", "5710", "PME", "false"]


def test_a_position_only_known_to_its_commune_is_rough(kept):
    assert kept["11111111100029"][17] == "true"
