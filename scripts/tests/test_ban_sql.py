"""scripts/extradata/ban.py's SQL, run on a real PostGIS: a throwaway database
("oimtest_ban", on the project's database server, made and dropped here), a made-up
département's file imported; the streets and addresses that come out checked. Skipped
when no database server is reachable (CI)."""

import gzip

import psycopg2
import pytest

from conftest import SCRIPTS
from extradata.ban import COLUMNS, BanAddresses

SCHEMA = SCRIPTS.parent / "schema" / "fork"
TEST_DATABASE = "oimtest_ban"
# The project's database server (docker-compose.yml: its superuser), from this computer.
SERVER = {"host": "127.0.0.1", "port": 5432, "user": "postgres", "password": "postgres"}
# The region: a box around Molsheim (degrees: west, south, east, north).
REGION = (7.4, 48.5, 7.6, 48.6)


def line(
    number: str, street: str, former: str = "", suffix: str = "", lon: str = "7.49"
) -> str:
    """A file's line: an address in Molsheim (67300), or in a former commune of it."""
    values = dict.fromkeys(COLUMNS, "")
    values |= {
        "numero": number,
        "rep": suffix,
        "nom_voie": street,
        "code_postal": "67120",
        "code_insee": "67300",
        "nom_commune": "Molsheim",
        "nom_ancienne_commune": former,
        "lon": lon,
        "lat": "48.54",
    }
    return ";".join(values[name] for name in COLUMNS)


LINES = [
    line("12", "Rue de la Gare"),
    line("12", "Rue de la Gare", suffix="bis"),
    line("3", "Rue de la Gare"),
    # The same name in a former commune merged into Molsheim: a street of its own.
    line("5", "Rue de la Gare", former="Altdorf"),
    # A former commune named as the one it merged into: not written twice.
    line("7", "Rue Haute", former="MOLSHEIM"),
    # A lieu-dit's line, no number: not an address.
    line("", "Le Bruch"),
    # Outside the region.
    line("1", "Rue du Loin", lon="8.5"),
]


@pytest.fixture(scope="module")
def database(tmp_path_factory, monkeypatch_module):
    """The throwaway database, extra.sql run and the made-up file imported, and the
    source that imported it (its download the made-up file)."""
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
        file = tmp_path_factory.mktemp("ban") / "adresses-67.csv.gz"
        file.write_bytes(
            gzip.compress(("\n".join([";".join(COLUMNS), *LINES]) + "\n").encode())
        )
        source = BanAddresses()
        monkeypatch_module.setattr(source, "download", lambda department: file)
        with connection, connection.cursor() as cur:
            prepare(cur, source)
            source.run(connection, cur, ["67"])
        yield connection, source
    finally:
        connection.close()
        with admin.cursor() as cur:
            cur.execute(f"DROP DATABASE IF EXISTS {TEST_DATABASE}")
        admin.close()


@pytest.fixture(scope="module")
def monkeypatch_module():
    with pytest.MonkeyPatch.context() as patch:
        yield patch


def prepare(cur, source: BanAddresses) -> None:
    """The schema, the source's row and the region (as cli.py makes them)."""
    cur.execute("CREATE EXTENSION IF NOT EXISTS unaccent")
    for name in ("distances", "extra"):
        cur.execute((SCHEMA / f"{name}.sql").read_text())
    cur.execute(
        "INSERT INTO extra.source (source, name, licence, attribution) VALUES (%s, %s, %s, %s)",
        (source.id, source.name, source.licence, source.attribution),
    )
    cur.execute(
        """CREATE TEMP TABLE extra_region AS
           SELECT ST_Transform(ST_MakeEnvelope(%s, %s, %s, %s, 4326), 3857) AS geom""",
        REGION,
    )


def rows(connection, sql: str) -> list[tuple]:
    with connection.cursor() as cur:
        cur.execute(sql)
        return cur.fetchall()


def test_a_street_once_with_its_town_postcode_and_words(database):
    streets = rows(
        database[0],
        'SELECT name, town, postcodes, words FROM extra.address_street ORDER BY town, name COLLATE "C"',
    )
    assert streets == [
        ("Rue Haute", "Molsheim", "67120", "rue haute molsheim molsheim 67120"),
        ("Rue de la Gare", "Molsheim", "67120", "rue de la gare molsheim 67120"),
        (
            "Rue de la Gare",
            "Molsheim (Altdorf)",
            "67120",
            "rue de la gare molsheim altdorf 67120",
        ),
    ]


def test_each_number_and_suffix_on_its_street(database):
    addresses = rows(
        database[0],
        """SELECT s.town, a.number, a.suffix FROM extra.address a
             JOIN extra.address_street s ON s.id = a.street ORDER BY 1, 2, 3 NULLS FIRST""",
    )
    assert addresses == [
        ("Molsheim", 3, None),
        ("Molsheim", 7, None),
        ("Molsheim", 12, None),
        ("Molsheim", 12, "bis"),
        ("Molsheim (Altdorf)", 5, None),
    ]


def test_importing_again_replaces_what_was_imported(database):
    connection, source = database
    with connection.cursor() as cur:
        source.run(connection, cur, ["67"])
    assert rows(connection, "SELECT count(*) FROM extra.address") == [(5,)]
    assert rows(connection, "SELECT count(*) FROM extra.address_street") == [(3,)]
