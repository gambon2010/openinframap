"""Fork: extra data (scripts/extra_data.py): France's addresses, from the Base Adresse
Nationale (adresse.data.gouv.fr: a file per département, updated nightly). Each street
once (extra.address_street: its commune, postcodes and the words a search matches),
its addresses a number, suffix and position each (extra.address); found by the search
box (web-backend search/addresses.py: "12 rue de la Gare Molsheim")."""

from __future__ import annotations

import gzip
from pathlib import Path
from typing import ClassVar

import netsafe

from .base import EXTRA_DIR, downloaded_on
from .france import FrenchSource

DOWNLOAD = "https://adresse.data.gouv.fr/data/ban/adresses/latest/csv/adresses-{department}.csv.gz"

# The files' columns, in their order (a header line, semicolons): the staging table
# takes them all, as text; the import reads a few.
COLUMNS = [
    "id",
    "id_fantoir",
    "numero",
    "rep",
    "nom_voie",
    "code_postal",
    "code_insee",
    "nom_commune",
    "code_insee_ancienne_commune",
    "nom_ancienne_commune",
    "x",
    "y",
    "lon",
    "lat",
    "type_position",
    "alias",
    "nom_ld",
    "libelle_acheminement",
    "nom_afnor",
    "source_position",
    "source_nom_voie",
    "certification_commune",
    "cad_parcelles",
]

# A département's streets: grouped by commune, name and former commune (a street of a
# commune merged into another keeps its old commune's name: two "Rue de l'Église"),
# each given its id; those outside the region left out.
STREETS = """
    CREATE TEMP TABLE ban_street AS
    SELECT nextval('extra.address_street_id_seq')::integer AS id, *
      FROM (SELECT code_insee, nom_voie, nom_ancienne_commune,
                   min(nom_commune) AS commune,
                   string_agg(DISTINCT code_postal, ' ' ORDER BY code_postal) AS postcodes,
                   (array_agg(lon ORDER BY numero::integer))[1]::real AS lon,
                   (array_agg(lat ORDER BY numero::integer))[1]::real AS lat
              FROM ban_in
             GROUP BY code_insee, nom_voie, nom_ancienne_commune) grouped
     WHERE EXISTS (SELECT 1 FROM extra_region r
                    WHERE ST_Intersects(r.geom, ST_Transform(ST_SetSRID(ST_MakePoint(lon, lat), 4326), 3857)))
"""
SAVE_STREETS = """
    INSERT INTO extra.address_street (id, source, insee, name, town, postcodes, words, lon, lat)
    SELECT id, %s, code_insee, nom_voie, town, postcodes,
           lower(unaccent(concat_ws(' ', nom_voie, commune, nom_ancienne_commune, postcodes))),
           lon, lat
      FROM (SELECT *, CASE WHEN extra.same_name(nom_ancienne_commune, commune)
                                OR coalesce(nom_ancienne_commune, '') = '' THEN commune
                           ELSE commune || ' (' || nom_ancienne_commune || ')' END AS town
              FROM ban_street) s
"""
SAVE_ADDRESSES = """
    INSERT INTO extra.address (street, number, suffix, lon, lat)
    SELECT s.id, a.numero::integer, nullif(a.rep, ''), a.lon::real, a.lat::real
      FROM ban_in a
      JOIN ban_street s ON s.code_insee = a.code_insee AND s.nom_voie = a.nom_voie
                       AND s.nom_ancienne_commune IS NOT DISTINCT FROM a.nom_ancienne_commune
"""


class BanAddresses(FrenchSource):
    """France's addresses (the Base Adresse Nationale), for the search."""

    id = "fr-ban"
    name = "Base Adresse Nationale: France's addresses"
    licence = "Licence Ouverte 2.0 (Etalab)"
    attribution = "Base Adresse Nationale"
    url = "https://adresse.data.gouv.fr"
    FOLDER = EXTRA_DIR / "fr-ban"

    CHOICES: ClassVar[dict[str, tuple[str, list[str]]]] = {
        "addresses": (
            "Addresses, for the search box (Base Adresse Nationale)",
            ["addresses"],
        ),
    }

    def offer(self, region: dict) -> list[tuple[str, str, str]]:
        involved = self.involved(region)
        if not involved:
            return []
        cost = (
            f"{involved} département(s): about 10 MB to download and 25 MB in the "
            "database each (all of France: 950 MB, 2.5 GB)"
        )
        return [("addresses", self.CHOICES["addresses"][0], cost)]

    def run(self, conn, cur, areas: list[str], only: list[str] | None = None) -> int:
        if only and not any(word in "addresses" for word in only):
            return 0
        print(f"    addresses (Base Adresse Nationale), {len(areas)} département(s)")
        forget_addresses(conn, cur, self.id)
        kept = 0
        for department in areas:
            kept += self.import_department(cur, department)
            conn.commit()
        cur.execute("ANALYZE extra.address_street")
        cur.execute("ANALYZE extra.address")
        conn.commit()
        print(f"      {kept} addresses in the region", flush=True)
        return kept

    def import_department(self, cur, department: str) -> int:
        """A département's streets and addresses inside the region; how many addresses."""
        path = self.download(department)
        load_file(cur, path)
        cur.execute("DROP TABLE IF EXISTS ban_street")
        cur.execute(STREETS)
        cur.execute(SAVE_STREETS, (self.id,))
        streets = cur.rowcount
        cur.execute(SAVE_ADDRESSES)
        addresses = cur.rowcount
        print(
            f"      {department}: {addresses} addresses, {streets} streets", flush=True
        )
        return addresses

    def download(self, department: str) -> Path:
        """A département's file (kept; downloaded again with --refresh)."""
        path = self.FOLDER / f"adresses-{department}.csv.gz"
        if self.refresh:
            path.unlink(missing_ok=True)
        if path.exists():
            print(
                f"      {department}: the download of {downloaded_on(path)}", flush=True
            )
            return path
        self.FOLDER.mkdir(parents=True, exist_ok=True)
        netsafe.fetch_file(DOWNLOAD.format(department=department), path)
        return path


def forget_addresses(conn, cur, source_id: str) -> None:
    """The source's streets and addresses deleted (an import replaces them)."""
    cur.execute(
        """DELETE FROM extra.address a USING extra.address_street s
            WHERE a.street = s.id AND s.source = %s""",
        (source_id,),
    )
    cur.execute("DELETE FROM extra.address_street WHERE source = %s", (source_id,))
    conn.commit()


def load_file(cur, path: Path) -> None:
    """A département's file into the staging table, emptied first, its addresses only."""
    columns = ", ".join(f"{name} text" for name in COLUMNS)
    cur.execute(f"CREATE TEMP TABLE IF NOT EXISTS ban_in ({columns})")
    cur.execute("TRUNCATE ban_in")
    with gzip.open(path, "rb") as f:
        cur.copy_expert(
            "COPY ban_in FROM STDIN WITH (FORMAT csv, DELIMITER ';', HEADER true)", f
        )
    # What can't be searched as "a number on a street": no number (a lieu-dit's), no
    # street's name, no position.
    cur.execute(
        """DELETE FROM ban_in
            WHERE coalesce(numero, '') !~ '^[0-9]+$' OR nom_voie IS NULL OR lon IS NULL OR lat IS NULL"""
    )
