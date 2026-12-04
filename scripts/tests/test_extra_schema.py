"""schema/fork/extra.sql: what a rebuild keeps must stand on its own. A rebuild saves
the extra schema alone and restores it into a fresh database before the fork's SQL
runs (lib/extra.sh, build/steps.sh), so a view or index there calling one of the
fork's functions in public (named oim_...) fails the restore, and the extra data is
dropped (a view called oim_has_arrondissements once)."""

import re

from conftest import SCRIPTS

EXTRA_SQL = SCRIPTS.parent / "schema" / "fork" / "extra.sql"
# A statement making a view or an index of the extra schema.
KEPT_OBJECT = re.compile(
    r"^\s*CREATE\s+(?:OR\s+REPLACE\s+)?(?:VIEW\s+extra\.|INDEX\b.*\bON\s+extra\.)",
    re.IGNORECASE | re.DOTALL,
)
FORK_FUNCTION = re.compile(r"\boim_\w+\s*\(")


def statements(sql: str) -> list[str]:
    """The file's statements, comments left out (function bodies kept whole)."""
    without_comments = re.sub(r"--[^\n]*", "", sql)
    return [part for part in re.split(r";\s*\n", without_comments) if part.strip()]


def test_the_extra_schema_s_views_and_indexes_call_no_function_of_public():
    calling_public = [
        statement.strip().splitlines()[0]
        for statement in statements(EXTRA_SQL.read_text())
        if KEPT_OBJECT.match(statement) and FORK_FUNCTION.search(statement)
    ]
    assert calling_public == []


def test_the_check_sees_a_view_calling_one():
    view = "CREATE OR REPLACE VIEW extra.v AS SELECT 1 WHERE NOT oim_x(code)"
    assert KEPT_OBJECT.match(view) and FORK_FUNCTION.search(view)


def test_every_table_naming_its_source_is_counted():
    # A rebuild saves the extra data only when it holds features: a table not counted
    # (the radio sites, addresses, companies once) would be dropped with its source.
    from extradata.base import FEATURE_TABLES

    sources = re.findall(
        r"CREATE TABLE IF NOT EXISTS extra\.(\w+) \((?:(?!\);).)*?\bsource text NOT NULL REFERENCES extra\.source",
        EXTRA_SQL.read_text(),
        re.DOTALL,
    )
    # The addresses are counted through their streets (ADDRESS_COUNT), the people
    # through their companies (company_officer).
    assert set(sources) - {"address_street", "person"} == set(FEATURE_TABLES)
