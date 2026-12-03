"""scripts/extradata/elected_lists.py: the 2026 municipal lists read from the
results' and candidates' files (rows as the files have them, made-up communes and
people), then joined to the register's mandates as they're loaded, on a real PostGIS (a throwaway
database, "oimtest_elected", made and dropped here; skipped when no database server is
reachable, as in CI)."""

import psycopg2
import pytest
from conftest import SCRIPTS

from extradata.elected import COLUMNS as MANDATE_COLUMNS
from extradata.elected import load_mandates
from extradata.elected_lists import (
    CANDIDATE_COLUMNS,
    candidates_of_lists,
    label_text,
    percent,
    winning_lists,
)

# --- Reading the files ----------------------------------------------------------


def test_a_label_as_a_person_says_it():
    assert label_text("Liste divers centre") == "Divers centre"
    assert label_text("Liste du Rassemblement National") == "Rassemblement National"
    assert label_text("Liste d'union à gauche") == "Union à gauche"
    assert label_text("Liste de La France insoumise") == "La France insoumise"
    assert label_text("Liste Reconquête !") == "Reconquête !"
    # "des" is "de les": the list of Les Républicains.
    assert label_text("Liste des Républicains") == "Les Républicains"


def test_a_share_of_the_votes_as_published():
    assert percent("65,58%") == 65.58
    assert percent("100,00%") == 100.0
    assert percent("") is None


def results_row(commune="67300", *lists: dict) -> dict:
    row = {"Code commune": commune}
    for number, details in enumerate(lists, 1):
        row |= {f"{column} {number}": value for column, value in details.items()}
    return row


def list_result(panel: str, label: str, name: str, votes: str, seats: str) -> dict:
    return {
        "Numéro de panneau": panel,
        "Nuance liste": label,
        "Libellé de liste": name,
        "% Voix/exprimés": votes,
        "Sièges au CM": seats,
    }


def test_the_lists_that_won_seats_with_their_name_label_and_share():
    row = results_row(
        "67300",
        list_result("1", "LDVC", "Molsheim Ensemble", "65,58%", "23"),
        list_result("2", "", "Molsheim Autrement", "34,42%", "6"),
        list_result("3", "LRN", "Molsheim d'abord", "4,10%", "0"),
    )
    assert winning_lists(row) == {
        ("67300", "1"): ("LDVC", "Molsheim Ensemble", 65.58),
        ("67300", "2"): (None, "Molsheim Autrement", 34.42),
    }


def candidate(commune="67300", panel="1", last="MARTIN", first="Jean-Paul") -> dict:
    return {
        "Code circonscription": commune,
        "Numéro de panneau": panel,
        "Nom sur le bulletin de vote": last,
        "Prénom sur le bulletin de vote": first,
        "Nuance de liste": "Liste divers centre",
    }


LISTS = {("67300", "1"): ("LDVC", "Molsheim Ensemble", 65.58)}


def test_a_candidate_of_a_list_that_won_seats_with_their_list():
    found = candidates_of_lists([candidate()], 1, LISTS, ["67"])
    assert [dict(zip(CANDIDATE_COLUMNS, row)) for row in found] == [
        {
            "commune": "67300",
            "last_name": "MARTIN",
            "first_name": "Jean-Paul",
            "panel": "1",
            "label": "LDVC",
            "label_wording": "Divers centre",
            "list_name": "Molsheim Ensemble",
            "list_votes_pct": 65.58,
            "elected_round": 1,
        }
    ]


def test_a_list_without_seats_or_outside_the_region_left_out():
    lost = candidate(panel="3")
    elsewhere = candidate(commune="2A004")
    assert candidates_of_lists([lost, elsewhere], 1, LISTS, ["67"]) == []


# --- Joined to the register ------------------------------------------------------

SCHEMA = SCRIPTS.parent / "schema" / "fork"
TEST_DATABASE = "oimtest_elected"
# The project's database server (docker-compose.yml: its superuser), from this computer.
SERVER = {"host": "127.0.0.1", "port": 5432, "user": "postgres", "password": "postgres"}


def mandate(
    kind="cm", commune="67300", last="MARTIN", first="Jean-Paul", born="1964-03-25"
):
    values = dict.fromkeys(MANDATE_COLUMNS)
    values |= {
        "kind": kind,
        "commune": commune,
        "last_name": last,
        "first_name": first,
        "born": born,
    }
    return tuple(values[column] for column in MANDATE_COLUMNS)


def listed(
    commune="67300",
    last="MARTIN",
    first="Jean-Paul",
    panel="1",
    name="Molsheim Ensemble",
):
    return (commune, last, first, panel, "LDVC", "Divers centre", name, 65.58, 1)


MANDATES = [
    mandate(),
    # Written otherwise on the ballot: accents and case.
    mandate(last="MÜLLER", first="Hélène"),
    # A namesake in another commune: matched there, not here.
    mandate(commune="67001", last="SCHMITT", first="Paul"),
    # Two namesakes on two lists of one commune: neither guessed.
    mandate(last="WEBER", first="Marc"),
    # Not on any list (a replacement from another source...): no label.
    mandate(last="KLEIN", first="Anne"),
    # A community councillor was elected on their commune's list.
    mandate(kind="epci"),
]
CANDIDATES = [
    listed(),
    listed(last="Muller", first="HELENE"),
    listed(commune="67300", last="SCHMITT", first="Paul"),
    listed(last="WEBER", first="Marc", panel="1"),
    listed(last="WEBER", first="Marc", panel="2", name="Molsheim Autrement"),
]


@pytest.fixture(scope="module")
def database():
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
            prepare(cur)
            load_mandates(connection, cur, MANDATES, CANDIDATES, "fr-elected")
        yield connection
    finally:
        connection.close()
        with admin.cursor() as cur:
            cur.execute(f"DROP DATABASE IF EXISTS {TEST_DATABASE}")
        admin.close()


def prepare(cur) -> None:
    """The schema and the source's row (as cli.py makes them)."""
    cur.execute("CREATE EXTENSION IF NOT EXISTS unaccent")
    for name in ("distances", "extra"):
        cur.execute((SCHEMA / f"{name}.sql").read_text())
    cur.execute(
        "INSERT INTO extra.source (source, name, licence, attribution) VALUES ('fr-elected', 'test', 'test', 'test')"
    )


def list_of(connection, kind: str, commune: str, last_name: str) -> tuple:
    with connection.cursor() as cur:
        cur.execute(
            """SELECT label, list_name, list_votes_pct, elected_round FROM extra.elected_mandate
                WHERE kind = %s AND commune = %s AND last_name = %s""",
            (kind, commune, last_name),
        )
        return cur.fetchone()


def test_a_councillor_s_list_by_commune_and_names(database):
    assert list_of(database, "cm", "67300", "MARTIN") == (
        "LDVC",
        "Molsheim Ensemble",
        65.58,
        1,
    )


def test_names_matched_without_accents_or_case(database):
    assert list_of(database, "cm", "67300", "MÜLLER")[1] == "Molsheim Ensemble"


def test_a_namesake_in_another_commune_not_matched(database):
    assert list_of(database, "cm", "67001", "SCHMITT") == (None, None, None, None)


def test_namesakes_on_two_lists_of_a_commune_not_guessed(database):
    assert list_of(database, "cm", "67300", "WEBER") == (None, None, None, None)


def test_a_councillor_on_no_list_keeps_none(database):
    assert list_of(database, "cm", "67300", "KLEIN") == (None, None, None, None)


def test_a_community_mandate_takes_the_person_s_municipal_list(database):
    assert list_of(database, "epci", "67300", "MARTIN")[1] == "Molsheim Ensemble"


def test_each_label_s_wording_once(database):
    with database.cursor() as cur:
        cur.execute("SELECT code, label FROM extra.political_label")
        assert cur.fetchall() == [("LDVC", "Divers centre")]
