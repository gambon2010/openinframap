"""The fork's tables never take a name the importer's mapping uses (imposm/*.py: table
"marker" is osm_marker): a fork table of that name would be emptied by the loader, or
the import would fill it with something else. osm_marker, upstream's pipeline markers,
was nearly reused for the search's distance markers."""

import re

from conftest import SCRIPTS

REPO = SCRIPTS.parent
# imposm's tables: table("marker", ...), prefixed (imposm/main.py's config).
IMPOSM_TABLE = re.compile(r"""\btable\(\s*["'](\w+)["']""")
# The fork's own tables (not temporary ones, which live for one run).
FORK_TABLE = re.compile(
    r"CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(\w+)\b", re.IGNORECASE
)
PREFIX = "osm_"


def imposm_tables() -> set[str]:
    names = set()
    for path in (REPO / "imposm").glob("*.py"):
        names |= {PREFIX + name for name in IMPOSM_TABLE.findall(path.read_text())}
    return names


def fork_tables() -> set[str]:
    names = set()
    for path in (REPO / "schema" / "fork").glob("*.sql"):
        names |= set(FORK_TABLE.findall(path.read_text()))
    return names


def test_no_fork_table_has_an_imported_table_s_name():
    assert imposm_tables() & fork_tables() == set()


def test_both_lists_are_read():
    assert "osm_marker" in imposm_tables()
    assert "osm_named_way" in fork_tables()
