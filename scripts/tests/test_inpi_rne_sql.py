"""scripts/extradata/inpi_rne_load.py's SQL, run on a real PostGIS: a throwaway database
("oimtest_inpi", on the project's database server, made and dropped here), made-up
mandates loaded; the people that come out and their companies checked. Skipped when no
database server is reachable (CI)."""

import csv

import psycopg2
import pytest
from conftest import SCRIPTS

from extradata import inpi_rne_load
from extradata.inpi_rne import InpiOfficers
from extradata.inpi_rne_load import COLUMNS, SOLE_TRADER, load_officers
from extradata.people import place_people

SCHEMA = SCRIPTS.parent / "schema" / "fork"
TEST_DATABASE = "oimtest_inpi"
# The project's database server (docker-compose.yml: its superuser), from this computer.
SERVER = {"host": "127.0.0.1", "port": 5432, "user": "postgres", "password": "postgres"}
FILED = "2025-09-30T10:16:01+02:00"
FILED_BEFORE = "2024-01-15T08:00:00+01:00"


@pytest.fixture
def connection():
    """The throwaway database, extra.sql run and the source's row made."""
    try:
        admin = psycopg2.connect(**SERVER, dbname="postgres", connect_timeout=3)
    except psycopg2.OperationalError:
        pytest.skip("no database server (bash scripts/start.sh)")
    admin.autocommit = True
    with admin.cursor() as cur:
        cur.execute(f"DROP DATABASE IF EXISTS {TEST_DATABASE}")
        cur.execute(f"CREATE DATABASE {TEST_DATABASE} TEMPLATE template_postgis")
    connection = psycopg2.connect(**SERVER, dbname=TEST_DATABASE)
    try:
        with connection, connection.cursor() as cur:
            cur.execute("CREATE EXTENSION IF NOT EXISTS unaccent")
            for name in ("distances", "extra"):
                cur.execute((SCHEMA / f"{name}.sql").read_text())
            cur.execute(
                "INSERT INTO extra.source (source, name, licence, attribution) VALUES (%s, '', '', '')",
                (InpiOfficers.id,),
            )
        yield connection
    finally:
        connection.close()
        with admin.cursor() as cur:
            cur.execute(f"DROP DATABASE IF EXISTS {TEST_DATABASE}")
        admin.close()


def person(siren: int, filed: str = FILED, **more) -> dict:
    """A person's mandate in a company, as the CSV file has it."""
    return {
        "siren": siren,
        "role": "30",
        "last_name": "MARTIN",
        "first_names": "JEAN PAUL",
        "born": "1964-03",
        "home_commune": "67300",
        "home_postcode": "67120",
        "home_town": "Molsheim",
        "updated": filed,
    } | more


def load(connection, tmp_path, *mandates: dict) -> None:
    path = tmp_path / "officers.csv"
    with path.open("w", newline="") as out:
        csv.DictWriter(out, [*COLUMNS, "updated"]).writerows(mandates)
    with connection.cursor() as cur:
        load_officers(connection, cur, path, InpiOfficers.id)


def companies_by_person(connection) -> list[list[int]]:
    """Each person's companies."""
    with connection.cursor() as cur:
        cur.execute(
            """SELECT array_agg(o.siren ORDER BY o.siren) AS companies
                 FROM extra.person p JOIN extra.company_officer o ON o.person = p.id
                GROUP BY p.id ORDER BY companies"""
        )
        return [companies for (companies,) in cur.fetchall()]


def test_a_person_running_two_companies_is_there_once(connection, tmp_path):
    load(connection, tmp_path, person(1), person(2))
    assert companies_by_person(connection) == [[1, 2]]


@pytest.mark.parametrize(
    "other",
    [
        {"last_name": "MARTINE"},
        {"last_name": "MARTÍN"},
        {"used_name": "DUPONT"},
        {"first_names": "JEAN"},
        {"born": "1964-04"},
        {"home_commune": "67301"},
        {"home_postcode": "67190"},
    ],
)
def test_one_field_that_differs_makes_another_person(connection, tmp_path, other):
    load(connection, tmp_path, person(1), person(2, **other))
    assert companies_by_person(connection) == [[1], [2]]


def test_capitals_make_no_other_person(connection, tmp_path):
    load(
        connection,
        tmp_path,
        person(1),
        person(2, last_name="Martin", first_names="Jean Paul", home_town="MOLSHEIM"),
    )
    assert companies_by_person(connection) == [[1, 2]]


def test_a_town_s_name_counts_only_without_a_commune_code_or_postcode(
    connection, tmp_path
):
    abroad = {"home_commune": None, "home_postcode": None}
    load(
        connection,
        tmp_path,
        person(1),
        person(2, home_town="Molsheím"),
        person(3, **abroad, home_town="Genève"),
        person(4, **abroad, home_town="Geneve"),
    )
    assert companies_by_person(connection) == [[1, 2], [3], [4]]


def numbers(connection) -> dict[str, int]:
    """Each person's number, by their first names."""
    with connection.cursor() as cur:
        cur.execute("SELECT first_names, id FROM extra.person")
        return dict(cur.fetchall())


def test_a_person_keeps_their_number_when_loaded_again(connection, tmp_path):
    load(connection, tmp_path, person(1), person(2, first_names="MARIE"))
    first = numbers(connection)
    load(
        connection,
        tmp_path,
        person(3, first_names="ANNE"),
        person(2, first_names="MARIE"),
        person(1),
    )
    again = numbers(connection)
    assert (again["JEAN PAUL"], again["MARIE"]) == (first["JEAN PAUL"], first["MARIE"])


def test_two_people_with_one_number_stop_the_import(connection, tmp_path, monkeypatch):
    monkeypatch.setattr(inpi_rne_load, "PERSON_NUMBER", "1")
    with pytest.raises(SystemExit, match="same number"):
        load(connection, tmp_path, person(1), person(2, first_names="MARIE"))


@pytest.mark.parametrize("missing", ["born", "first_names"])
def test_without_a_birth_date_or_first_name_a_person_is_one_company_s(
    connection, tmp_path, missing
):
    unknown = {missing: None}
    load(
        connection,
        tmp_path,
        person(1, **unknown),
        person(1, role="73", **unknown),
        person(2, **unknown),
    )
    assert companies_by_person(connection) == [[1, 1], [2]]


def test_the_same_mandate_twice_is_one(connection, tmp_path):
    load(connection, tmp_path, person(1), person(1))
    assert companies_by_person(connection) == [[1]]


def test_a_company_filed_twice_keeps_its_latest_mandates(connection, tmp_path):
    load(
        connection,
        tmp_path,
        person(1, filed=FILED_BEFORE, last_name="DURAND"),
        person(1),
    )
    with connection.cursor() as cur:
        cur.execute("SELECT last_name FROM extra.person")
        assert cur.fetchall() == [("MARTIN",)]


def test_a_company_as_officer_is_no_person(connection, tmp_path):
    officer = {"siren": 1, "role": "71", "officer_siren": 784824153, "updated": FILED}
    load(connection, tmp_path, officer)
    with connection.cursor() as cur:
        cur.execute("SELECT person, officer_siren FROM extra.company_officer")
        assert cur.fetchall() == [(None, 784824153)]
        cur.execute("SELECT count(*) FROM extra.person")
        assert cur.fetchone() == (0,)


def test_loading_again_replaces_what_was_loaded(connection, tmp_path):
    load(connection, tmp_path, person(1), person(2))
    load(connection, tmp_path, person(3))
    assert companies_by_person(connection) == [[3]]


def test_removing_the_source_removes_its_people_and_mandates(connection, tmp_path):
    load(connection, tmp_path, person(1), person(2))
    with connection.cursor() as cur:
        cur.execute("DELETE FROM extra.source")
        cur.execute("SELECT count(*) FROM extra.person")
        assert cur.fetchone() == (0,)
    assert companies_by_person(connection) == []


def add_company(connection, siren: int, **more) -> None:
    """A company's head office, as sirene.py loads it."""
    values = {
        "siret": siren * 100000 + 10,
        "source": InpiOfficers.id,
        "name": "BOULANGERIE",
        "legal_name": None,
        "head_office": True,
        "opened": "2010-01-01",
        "closed": None,
        "lon": 7.5,
        "lat": 48.5,
        "commune": "67300",
        "rough": False,
    } | more
    with connection.cursor() as cur:
        cur.execute(
            f"""INSERT INTO extra.company ({", ".join(values)})
                VALUES ({", ".join(["%s"] * len(values))})""",
            list(values.values()),
        )


def main_company(connection) -> list[tuple]:
    with connection.cursor() as cur:
        cur.execute("SELECT companies, siret / 100000, lon, closed FROM extra.person")
        return cur.fetchall()


def test_a_person_is_placed_at_their_newest_open_company(connection, tmp_path):
    add_company(connection, 1, opened="1990-01-01")
    add_company(connection, 2, opened="2000-01-01", lon=2)
    add_company(connection, 3, opened="2020-01-01", closed="2021-01-01")
    load(connection, tmp_path, person(1), person(2), person(3), person(3, role="73"))
    assert main_company(connection) == [(3, 2, 2.0, False)]


def test_people_are_placed_again_when_the_companies_are_imported(connection, tmp_path):
    load(connection, tmp_path, person(1))
    assert main_company(connection) == [(1, None, None, None)]
    first = numbers(connection)
    add_company(connection, 1)
    with connection.cursor() as cur:
        place_people(connection, cur)
    assert main_company(connection) == [(1, 1, 7.5, False)]
    assert numbers(connection) == first
    assert companies_by_person(connection) == [[1]]


def test_a_sole_trader_is_kept_only_when_insee_publishes_their_name(
    connection, tmp_path
):
    add_company(connection, 1)
    add_company(connection, 2, name="LE FOURNIL", legal_name="[ND]")
    traders = [
        person(siren, role=SOLE_TRADER, first_names=name)
        for siren, name in ((1, "ANNE"), (2, "MARIE"), (3, "LUC"))
    ]
    load(connection, tmp_path, *traders)
    assert list(numbers(connection)) == ["ANNE"]
