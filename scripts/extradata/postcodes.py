"""Fork: extra data (scripts/extra_data.py), with the communes (communes.py): each
French commune's postcodes, for the search box ("67000" finds Strasbourg). From La
Poste's Base officielle des codes postaux (Hexasmal: a commune's INSEE code and its
postcodes, a row each; data.gouv.fr). A commune can have several postcodes, a postcode
several communes. Paris, Lyon and Marseille's go to their arrondissements (75101...,
in the communes' outlines too), as La Poste lists them."""

from __future__ import annotations

import csv
from collections.abc import Iterable

import psycopg2.extras

import netsafe

from .base import EXTRA_DIR

DOWNLOAD = "https://data.laposte.fr/data-fair/api/v1/datasets/laposte-hexasmal/raw"
FILE = EXTRA_DIR / "fr-postcodes.csv"
# The file's encoding and separator (La Poste's export: Latin-1, semicolons).
ENCODING, SEPARATOR = "latin-1", ";"


def import_postcodes(conn, cur, source_id: str, refresh: bool) -> int:
    """The region's communes' postcodes (those in extra.commune), replacing the
    source's; how many (commune, postcode) pairs."""
    print("    postcodes (La Poste)")
    if refresh:
        FILE.unlink(missing_ok=True)
    netsafe.fetch_file(DOWNLOAD, FILE)
    with FILE.open(encoding=ENCODING, newline="") as f:
        pairs = postcode_pairs(csv.reader(f, delimiter=SEPARATOR))
    cur.execute(
        "CREATE TEMP TABLE IF NOT EXISTS extra_postcode_in (commune text, postcode text)"
    )
    cur.execute("TRUNCATE extra_postcode_in")
    psycopg2.extras.execute_values(
        cur, "INSERT INTO extra_postcode_in VALUES %s", sorted(pairs), page_size=5000
    )
    cur.execute("DELETE FROM extra.postcode WHERE source = %s", (source_id,))
    cur.execute(
        """INSERT INTO extra.postcode (source, commune, postcode)
           SELECT DISTINCT %s, p.commune, p.postcode
             FROM extra_postcode_in p JOIN extra.commune c ON c.code = p.commune""",
        (source_id,),
    )
    kept = cur.rowcount
    conn.commit()
    print(f"      {kept} postcodes of the region's communes", flush=True)
    return kept


def postcode_pairs(rows: Iterable[list[str]]) -> set[tuple[str, str]]:
    """(commune's INSEE code, postcode) from the file's rows (its header, starting
    with "#", left out)."""
    pairs = set()
    for row in rows:
        if not row or row[0].startswith("#"):
            continue
        pairs.add((row[0].strip(), row[2].strip()))
    return pairs
