"""directory/query.py, people_query.py and people_pages.py on a real PostGIS: a throwaway
database ("oimtest_directory", on the project's database server, made and dropped here)
with a few made-up companies, people and elected officials. Skipped when no database
server is reachable (CI)."""

import asyncio
import datetime
from pathlib import Path

import asyncpg  # type: ignore[import-untyped]
import pytest
from sqlalchemy.ext.asyncio import AsyncConnection, create_async_engine

from src.fork.directory.filters import read_filters
from src.fork.directory.found import Found, find
from src.fork.directory.pages import csv_file
from src.fork.directory.people_pages import people_results, person_card
from src.fork.directory.places import degrees
from src.fork.directory.query import CLOSED, ELECTED, ROUGH

SCHEMA = Path(__file__).parents[3] / "schema" / "fork"
NAME = "oimtest_directory"
# The project's database server (docker-compose.yml: its superuser), from this computer.
SERVER = "postgresql://postgres:postgres@127.0.0.1:5432"

# Anne runs a bakery in Molsheim and a closed one in Paris, Luc the same bakery; Marie's
# company isn't in SIRENE. Zoé is Molsheim's mayor, Paul a member of parliament.
ANNE, LUC, MARIE = 1, 2, 3
MOLSHEIM, STRASBOURG, PARIS = (7.49, 48.54), (7.75, 48.58), (2.35, 48.85)
DATA = """
    INSERT INTO extra.source (source, name, licence, attribution) VALUES ('test', '', '', '');
    INSERT INTO extra.activity (code, label, division, section) VALUES ('10.71C', 'Boulangerie', '10', 'C');
    INSERT INTO extra.company (siret, source, name, activity, postcode, town, commune, opened, closed,
                               head_office, lon, lat, rough) VALUES
        (10000010, 'test', 'LE FOURNIL', '10.71C', '67120', 'MOLSHEIM', '67300', '2010-01-01', NULL,
         true, 7.49, 48.54, false),
        (10000028, 'test', 'LE FOURNIL', '10.71C', '67000', 'STRASBOURG', '67482', '2015-01-01', NULL,
         false, 7.75, 48.58, true),
        (20000010, 'test', 'AU BON PAIN', '10.71C', '75004', 'PARIS', '75104', '2020-01-01', '2022-01-01',
         true, 2.35, 48.85, false);
    INSERT INTO extra.officer_role (code, label) VALUES ('30', 'Gérant'), ('73', 'Président de SAS');
    INSERT INTO extra.person (id, source, last_name, first_names, born, home_commune, home_postcode,
                              home_town, companies, siret, lon, lat, commune, opened, closed, rough) VALUES
        (1, 'test', 'MARTIN', 'ANNE', '1964-03', '75104', '75004', 'Paris', 2, 10000010, 7.49, 48.54,
         '67300', '2010-01-01', false, false),
        (2, 'test', 'KLEIN', 'LUC', '1980-01', '67300', '67120', 'Molsheim', 1, 10000010, 7.49, 48.54,
         '67300', '2010-01-01', false, false),
        (3, 'test', 'MARTIN', 'MARIE', NULL, NULL, NULL, NULL, 1, NULL, NULL, NULL, NULL, NULL, NULL, NULL);
    INSERT INTO extra.company_officer (source, siren, role, person) VALUES
        ('test', 100, '30', 1), ('test', 100, '73', 1), ('test', 200, '30', 1), ('test', 100, '30', 2),
        ('test', 300, '30', 3);
    INSERT INTO extra.departement (code, name) VALUES ('67', 'Bas-Rhin');
    INSERT INTO extra.postcode (source, postcode, commune) VALUES ('test', '67120', '67300');
    INSERT INTO extra.elected_mandate (source, kind, office, commune, area_name, last_name, first_name,
                                       born, label, area_code) VALUES
        ('test', 'cm', 'Maire', '67300', 'Molsheim', 'MARTIN', 'Zoé', '1970-05-01', 'LDVC', '67300'),
        ('test', 'cd', NULL, NULL, 'Molsheim', 'MARTIN', 'Zoé', '1970-05-01', NULL, '6712'),
        ('test', 'dep', NULL, NULL, '2Ème Circonscription', 'WEBER', 'Paul', '1960-01-01', NULL, '6702'),
        ('test', 'cr', NULL, NULL, 'Grand Est', 'WEBER', 'Rose', '1960-01-01', NULL, '44');
    CREATE TABLE search_town_hall (commune text, name text, lon float8, lat float8);
    INSERT INTO search_town_hall VALUES ('67300', 'Molsheim', 7.5, 48.55), ('75056', 'Paris', 2.36, 48.86);
"""


async def on_server(sql: str) -> None:
    connection = await asyncpg.connect(f"{SERVER}/postgres", timeout=3)
    try:
        await connection.execute(sql)
    finally:
        await connection.close()


async def fill() -> None:
    connection = await asyncpg.connect(f"{SERVER}/{NAME}")
    try:
        await connection.execute("CREATE EXTENSION IF NOT EXISTS unaccent")
        for name in ("distances", "extra"):
            await connection.execute((SCHEMA / f"{name}.sql").read_text())
        await connection.execute(DATA)
    finally:
        await connection.close()


@pytest.fixture(scope="module", autouse=True)
def database():
    try:
        asyncio.run(on_server(f"DROP DATABASE IF EXISTS {NAME}"))
    except OSError:
        pytest.skip("no database server (bash scripts/start.sh)")
    asyncio.run(on_server(f"CREATE DATABASE {NAME} TEMPLATE template_postgis"))
    try:
        asyncio.run(fill())
        yield
    finally:
        asyncio.run(on_server(f"DROP DATABASE IF EXISTS {NAME}"))


def ask(question):
    """What a function of a connection to the database answers."""

    async def asked():
        engine = create_async_engine(f"{SERVER}/{NAME}".replace("postgresql", "postgresql+asyncpg"))
        try:
            async with engine.connect() as connection:
                return await question(connection)
        finally:
            await engine.dispose()

    return asyncio.run(asked())


def search(**filters: str) -> Found:
    return ask(lambda database: find(database, read_filters(filters)))


def people(**filters: str) -> set[int]:
    return set(search(**{"people": "work", "state": "all"} | filters).ids.tolist())


def place(found: Found) -> tuple[float, float]:
    [lon], [lat] = degrees(found.codes)
    return round(lon, 2), round(lat, 2)


def test_companies_near_and_inside():
    assert set(search(near="7.49~48.54~5").ids) == {10000010}
    assert set(search(near="7.49~48.54~30").ids) == {10000010, 10000028}
    assert set(search(inside="7.6~48~9~48~9~49~7.6~49").ids) == {10000028}
    assert set(search(inside="7~48~9~48~9~49~7~49", near="7.49~48.54~5").ids) == {10000010}


def test_companies_by_who_runs_them():
    assert set(search(person="anne martin", state="all").ids) == {10000010, 10000028, 20000010}
    assert set(search(run_by=str(ANNE), head_offices="1").ids) == {10000010}
    assert set(search(role="73", head_offices="1", state="all").ids) == {10000010}
    # What only elected officials have doesn't narrow the companies.
    assert not read_filters({"office": "mayor"}).narrowed


def test_a_person_by_themselves_is_at_their_main_company():
    # Whole words: Anne isn't Annette.
    assert people(person="ann") == set()
    found = search(people="work", person="anne")
    assert (found.ids.tolist(), place(found), found.sizes.tolist()) == ([ANNE], MOLSHEIM, [2])
    assert people(born="1980..1980") == {LUC}
    assert people(born="..1964-03", runs="1") == {ANNE}
    assert people(home="commune:75056") == {ANNE}
    assert people(role="73") == {ANNE}
    assert people(runs="2") == {ANNE}


def test_with_a_company_asked_for_a_person_is_at_that_one_once():
    assert people(activity="10") == {ANNE, LUC}
    closed = search(people="work", activity="10", state="closed")
    assert (closed.ids.tolist(), place(closed), closed.flags.tolist()) == ([ANNE], PARIS, [CLOSED])
    branch = search(people="work", area="commune:67482", person="luc")
    assert (place(branch), branch.flags.tolist()) == (STRASBOURG, [ROUGH])
    assert people(activity="10", role="73") == {ANNE}


def test_at_home_a_person_is_in_their_town():
    found = search(people="home", runs="2")
    # Paris has one town hall for its arrondissements.
    assert (place(found), found.flags.tolist()) == ((2.36, 48.86), [ROUGH])
    assert place(search(people="home", person="luc", activity="10")) == (7.5, 48.55)


def test_someone_without_a_place_is_counted():
    found = search(people="work", person="marie", state="all")
    assert (len(found), found.unplaced) == (0, 1)


def test_an_elected_official_is_at_their_town_hall_once():
    found = search(people="work", person="zoe")
    assert (len(found), place(found), found.flags.tolist()) == (1, (7.5, 48.55), [ELECTED])
    assert len(search(people="work", office="mayor")) == 1
    assert len(search(people="work", label="LDVC")) == 1
    assert len(search(people="work", office="deputy_mayor")) == 0
    # A region has no place.
    assert search(people="work", office="cr").unplaced == 1
    assert len(search(people="work", born="1970-05..1970-05")) == 1


def test_a_member_of_parliament_is_somewhere_in_their_departement():
    found = search(people="work", office="dep", area="departement:67")
    assert (place(found), found.flags.tolist()) == ((7.5, 48.55), [ELECTED | ROUGH])
    assert len(search(people="work", office="dep", exact_places="1")) == 0
    [line] = ask(lambda database: people_results(database, found.ids.tolist(), [MOLSHEIM]))
    assert line["elected"]["area"] == "2ème circonscription, Bas-Rhin"


def test_someone_with_two_mandates_is_listed_with_the_one_asked_for():
    number = search(people="work", person="zoe").ids.tolist()
    [line] = ask(lambda database: people_results(database, number, [MOLSHEIM], offices=["cd"]))
    assert (line["elected"]["kind"], line["elected"]["area"]) == ("cd", "Molsheim, Bas-Rhin")


def test_elected_officials_by_where_their_town_hall_is():
    for asked in (
        {"area": "departement:67"},
        {"area": "postcode:67120"},
        {"near": "7.5~48.55~1"},
        {"inside": "7~48~9~48~9~49~7~49"},
    ):
        assert len(search(people="work", office="mayor", **asked)) == 1, asked
    assert len(search(people="work", office="mayor", area="departement:75")) == 0
    # Together with those running companies there.
    assert len(search(people="work", area="departement:67")) == 4


def test_an_elected_official_has_no_company_home_or_role():
    for asked in ({"activity": "10"}, {"home": "commune:67300"}, {"role": "30"}, {"state": "closed"}):
        found = search(people="work", office="mayor", **asked)
        assert (len(found), found.unplaced) == (0, 0), asked


def test_a_person_s_line_and_card():
    [line] = ask(lambda database: people_results(database, [ANNE], [PARIS]))
    # The company they're drawn at.
    assert [run["head_office"]["name"] for run in line["officer"]["companies"]] == ["AU BON PAIN"]
    assert line["officer"]["companies_count"] == 2
    card = ask(lambda database: person_card(database, ANNE))
    assert card["name"] == "Anne MARTIN"
    runs = [(run["role"], run["head_office"]["name"]) for run in card["officer"]["companies"]]
    assert runs == [("Gérant, Président de SAS", "LE FOURNIL"), ("Gérant", "AU BON PAIN")]
    assert ask(lambda database: person_card(database, MARIE))["geometry"] is None
    assert ask(lambda database: person_card(database, 99)) is None


def test_an_elected_official_s_line_says_the_year_only():
    number = search(people="work", office="mayor").ids.tolist()
    [line] = ask(lambda database: people_results(database, number, [MOLSHEIM]))
    assert (line["kind"], line["name"], line["subtype"], line["town"]) == (
        "elected",
        "Zoé MARTIN",
        "Maire",
        "Molsheim",
    )
    assert line["elected"] == {"person": str(number[0]), "kind": "cm", "area": "Molsheim", "born": "1970"}


def test_the_files():
    async def file(database: AsyncConnection, **filters: str) -> str:
        asked = read_filters(filters)
        found = await find(database, asked)
        return "".join([part async for part in csv_file(database, found, asked)])

    companies = ask(lambda database: file(database, name="fournil", head_offices="1")).splitlines()
    assert companies[0].startswith("\ufeffsiret,name,company,activity")
    assert companies[1].startswith("10000010,LE FOURNIL,LE FOURNIL,10.71C,Boulangerie")
    lines = ask(lambda database: file(database, people="work", person="martin")).splitlines()
    assert len(lines) == 3
    assert any(line.startswith("MARTIN,,ANNE,1964-03,75004,Paris,2,") for line in lines)
    assert any(line.startswith("MARTIN,,Zoé,1970,,,,Maire") for line in lines)


def test_the_dates_are_days_since_1900():
    [day] = search(name="fournil", head_offices="1").days
    assert datetime.date(1900, 1, 1) + datetime.timedelta(days=int(day)) == datetime.date(2010, 1, 1)
