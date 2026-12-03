"""schema/fork/*.sql: each file creates the PostgreSQL extensions it uses. The build runs
them in order, rebuild-sql.sh a few of them, a restore before them: a file counting on
an earlier one stops the build there (places.sql's name_plain used unaccent before
site-parts.sql made it: a France build stopped after its first half hour)."""

import re

from conftest import SCRIPTS

SCHEMA = SCRIPTS.parent / "schema" / "fork"
# Each extension the fork uses, and what in a file uses it.
USES = {
    "unaccent": re.compile(r"\bunaccent\s*\("),
    "pg_trgm": re.compile(r"\bgin_trgm_ops\b|\bsimilarity\s*\(|\bword_similarity\s*\("),
}


def without_comments(sql: str) -> str:
    return re.sub(r"--[^\n]*", "", sql)


def missing_extensions(sql: str) -> set[str]:
    """The extensions a file's SQL uses without creating them."""
    code = without_comments(sql)
    return {
        name
        for name, use in USES.items()
        if use.search(code)
        and not re.search(
            rf"CREATE\s+EXTENSION\s+IF\s+NOT\s+EXISTS\s+{name}\b", code, re.IGNORECASE
        )
    }


def test_each_file_creates_the_extensions_it_uses():
    missing = {
        path.name: missing_extensions(path.read_text())
        for path in sorted(SCHEMA.glob("*.sql"))
    }
    assert {name: found for name, found in missing.items() if found} == {}


def test_the_check_sees_a_use_without_its_extension():
    assert missing_extensions("SELECT lower(unaccent(name)) FROM t;") == {"unaccent"}
    assert (
        missing_extensions(
            "CREATE EXTENSION IF NOT EXISTS unaccent;\nSELECT unaccent(n);"
        )
        == set()
    )
    # A comment naming it isn't a use.
    assert missing_extensions("-- unaccent(name) later\nSELECT 1;") == set()
