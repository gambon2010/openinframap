"""Fork: extra data (cli.py): what each source's features were last checked against
for what OpenStreetMap already has (extra.source.checked_against): the OpenStreetMap
data's date (oim_build_info) and the checking rules' fingerprint
(schema/fork/extra.sql). A build with the same of both skips the check (France: 77
minutes, reloading 19 million lines to find nothing new)."""

import hashlib

from .base import REPO_ROOT

RULES = REPO_ROOT / "schema" / "fork" / "extra.sql"


def checked_stamp(cur) -> str | None:
    """What a check now would be against ("2026-10-14T20:21:12Z 3f2a…"); None when
    the OpenStreetMap data's date isn't known (no build info)."""
    cur.execute("SELECT to_regclass('oim_build_info') IS NOT NULL")
    found = cur.fetchone()
    if not (found and found[0]):
        return None
    cur.execute("SELECT value FROM oim_build_info WHERE key = 'osm_timestamp'")
    row = cur.fetchone()
    if not row or row[0] in ("", "unknown"):
        return None
    return f"{row[0]} {rules_fingerprint()}"


def rules_fingerprint() -> str:
    return hashlib.md5(RULES.read_bytes()).hexdigest()[:12]


def all_checked(cur, stamp: str) -> bool:
    """Whether every source was last checked against this."""
    cur.execute(
        "SELECT count(*) FROM extra.source WHERE checked_against IS DISTINCT FROM %s",
        (stamp,),
    )
    found = cur.fetchone()
    return bool(found) and found[0] == 0


def note_checked(cur, source_id: str, stamp: str | None) -> None:
    """A source was just checked against `stamp` (None: unknown, checked again next time)."""
    cur.execute(
        "UPDATE extra.source SET checked_against = %s WHERE source = %s",
        (stamp, source_id),
    )
