"""schema/fork/site-rules.sql and the site-overrides-*.sql give only kinds the map draws
(web/src/fork/modules/sites/kinds.ts's site_kinds), or those sites.sql resolves."""

import re
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
SCHEMA = REPO_ROOT / "schema" / "fork"
KINDS = REPO_ROOT / "web" / "src" / "fork" / "modules" / "sites" / "kinds.ts"
# Kinds the name rules give that sites.sql turns into others (or leaves out).
RESOLVED_IN_SITES_SQL = {"not_military", "shooting_stand", "military_camp"}


def drawn_kinds() -> set[str]:
    kinds = KINDS.read_text()
    table = kinds[kinds.index("export const site_kinds") :]
    table = table[: table.index("\n}\n")]
    return set(re.findall(r"'([a-z_]+)'", table))


def rule_rows() -> list[tuple[int, str, str]]:
    sql = (SCHEMA / "site-rules.sql").read_text()
    return [
        (int(priority), kind, language)
        for priority, kind, language in re.findall(
            r"^\s*\((\d+), '([a-z_]+)', (?:true|false), '([a-z]{2})',",
            sql,
            re.MULTILINE,
        )
    ]


def test_the_rules_give_kinds_the_map_draws():
    rows = rule_rows()
    assert len(rows) > 20, "the rules' rows weren't read"
    unknown = {kind for _, kind, _ in rows} - drawn_kinds() - RESOLVED_IN_SITES_SQL
    assert not unknown


def test_a_kind_is_one_priority_in_every_language():
    priorities: dict[str, set[int]] = {}
    for priority, kind, _ in rule_rows():
        priorities.setdefault(kind, set()).add(priority)
    assert all(len(p) == 1 for p in priorities.values()), priorities


LIKELY = SCHEMA / "site-overrides-likely.sql"
# What the map says for the codes of a site's note and of the rule behind its kind.
WORDS = SCHEMA.parent.parent / "web/src/fork/modules/sites/why.ts"


def test_the_overrides_give_kinds_the_map_draws():
    sql = "".join(
        path.read_text()
        for path in SCHEMA.glob("site-overrides-*.sql")
        if path != LIKELY  # its notes: the test below
    )
    kinds = re.findall(
        r"^\s*\(-?\d+::bigint, (?:'(?:[^']|'')*'|NULL(?:::text)?),\s*'([a-z_]+)'",
        sql,
        re.MULTILINE,
    )
    assert len(kinds) == sql.count("::bigint"), "an override's row wasn't read"
    # 'none': not a site, left out (sites.sql).
    assert set(kinds) - {"none"} <= drawn_kinds()


def test_the_map_has_words_for_each_note_of_the_likely_sites():
    notes = set(re.findall(r"NULL(?:::text)?, '([a-z_]+)'", LIKELY.read_text()))
    assert notes
    assert all(f"{note}: t(" in WORDS.read_text() for note in notes)


def test_the_map_has_words_for_each_rule_that_gives_a_kind():
    sites = (SCHEMA / "sites.sql").read_text()
    cte = sites[
        sites.index("military_basis AS (") : sites.index("part_of_airfield AS (")
    ]
    own = (
        (SCHEMA / "site-kinds.sql").read_text().split("FUNCTION military_kind_basis")[1]
    )
    codes = set(re.findall(r"(?:THEN|ELSE) '([a-z_]+)'", cte + own.split("$$")[1]))
    assert codes >= {"name", "tags", "tower", "unknown"}
    assert all(f"{code}: t(" in WORDS.read_text() for code in codes)


def kind_by_name(name: str) -> str | None:
    """The kind the first matching rule gives a name, as military_kind reads them
    (Postgres' word marks \\m and \\M are Python's \\b)."""
    sql = (SCHEMA / "site-rules.sql").read_text()
    rows = re.findall(
        r"^\s*\((\d+), '([a-z_]+)', (?:true|false), '[a-z]{2}', '((?:[^']|'')*)'\)",
        sql,
        re.MULTILINE,
    )
    for _, kind, pattern in sorted(rows, key=lambda row: int(row[0])):
        python_pattern = pattern.replace("''", "'").replace(r"\m", r"\b")
        if re.search(python_pattern.replace(r"\M", r"\b"), name, re.IGNORECASE):
            return kind
    return None


def test_a_parade_ground_is_not_a_range_but_a_swiss_training_ground_is():
    assert kind_by_name("Place d'armes") is None
    assert kind_by_name("Place d’armes de Bure") == "military_range"
    assert kind_by_name("Champ de tir de Suippes") == "military_range"


def test_a_lunette_is_a_fortification():
    assert kind_by_name("Lunette d'Arçon") == "military_fort"


def disused_by_name(name: str) -> bool:
    """Whether is_disused_military's name pattern (site-kinds.sql) says a name is a
    site no longer in use (Postgres' word marks \\m and \\M are Python's \\b)."""
    sql = (SCHEMA / "site-kinds.sql").read_text()
    sql = sql[sql.index("FUNCTION is_disused_military") :]
    pattern = re.search(r"tags->'name' ~\* '((?:[^']|'')*)', false\)\n", sql)
    assert pattern, "the disused name pattern wasn't read"
    python_pattern = (
        pattern.group(1).replace("''", "'").replace(r"\m", r"\b").replace(r"\M", r"\b")
    )
    return re.search(python_pattern, name, re.IGNORECASE) is not None


def test_a_work_of_the_maginot_line_is_disused_but_a_barracks_named_after_maginot_is_not():
    assert disused_by_name("Ligne Maginot Casernement du Biesenberg")
    assert disused_by_name("Ligne-Maginot Bloc 3")
    assert not disused_by_name("Quartier Maginot")


def test_a_terrain_militaire_is_a_training_ground_a_camp_is_sorted_by_size():
    assert kind_by_name("Terrain militaire du Coudoulet") == "military_range"
    assert kind_by_name("Camp militaire de Suippes") == "military_camp"
