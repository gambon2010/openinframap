"""Fork: extra data (scripts/extra_data.py): IGN's 1:25 000 sheets, from the SCAN 25's
mosaic graph on IGN's Géoplateforme (WFS: the 10 km tiles each sheet gives the mosaic,
with the sheet's number, title and edition), each sheet's tiles joined into its outline
in extra.map_sheet, for the search box (web-backend search/sheets.py). IGN's current
numbers ("097_028" Molsheim): the classic TOP 25 numbers ("3716 OT") aren't published
as open data."""

from __future__ import annotations

import gzip
import json
from typing import ClassVar

import httpx
import psycopg2.extras

import netsafe

from .base import EXTRA_DIR, downloaded_on
from .france import FrenchSource

WFS = "https://data.geopf.fr/wfs/ows"
LAYER = "GEOGRAPHICALGRIDSYSTEMS.MAPS.SCAN25.GRAPHE-MOSAIQUAGE:graphe_scan25"
# The most features the Géoplateforme gives per request (9,057 tiles in all).
PAGE = 5000

# The region's sheets, each its tiles joined (they share edges: a union).
SHEETS = """
    INSERT INTO extra.map_sheet (number, source, title, edition, geometry)
    SELECT number, %s, min(title), max(edition), ST_Multi(ST_Union(geometry))
      FROM extra_sheet_tile t
     WHERE EXISTS (SELECT 1 FROM extra_region r WHERE ST_Intersects(r.geom, t.geometry))
     GROUP BY number
"""


class IgnMapSheets(FrenchSource):
    """IGN's 1:25 000 sheets (their numbers, titles and outlines)."""

    id = "fr-ign-sheets"
    name = "IGN: 1:25 000 map sheets (SCAN 25 mosaic graph)"
    licence = "Licence Ouverte 2.0 (Etalab)"
    attribution = "IGN"
    url = "https://geoservices.ign.fr/scan25"
    FILE = EXTRA_DIR / "fr-ign-sheets.json.gz"

    CHOICES: ClassVar[dict[str, tuple[str, list[str]]]] = {
        "sheets": ("IGN 1:25 000 map sheets, for the search box", ["sheets"]),
    }

    def offer(self, region: dict) -> list[tuple[str, str, str]]:
        if not self.involved(region):
            return []
        cost = (
            f"downloaded {downloaded_on(self.FILE)}"
            if self.FILE.exists()
            else "20 MB, once for all of France, seconds"
        )
        return [("sheets", self.CHOICES["sheets"][0], cost)]

    def run(self, conn, cur, areas: list[str], only: list[str] | None = None) -> int:
        if only and not any(word in "sheets" for word in only):
            return 0
        print("    IGN 1:25 000 sheets")
        tiles = self.tiles()
        cur.execute(
            """CREATE TEMP TABLE IF NOT EXISTS extra_sheet_tile
                   (number text, title text, edition integer, geometry geometry(MultiPolygon, 3857))"""
        )
        cur.execute("TRUNCATE extra_sheet_tile")
        psycopg2.extras.execute_values(
            cur,
            "INSERT INTO extra_sheet_tile VALUES %s",
            [tile_row(tile) for tile in tiles],
            template="(%s, %s, %s, ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(%s), 3857)))",
            page_size=1000,
        )
        cur.execute("DELETE FROM extra.map_sheet WHERE source = %s", (self.id,))
        cur.execute(SHEETS, (self.id,))
        kept = cur.rowcount
        conn.commit()
        print(f"      {kept} sheets in the region (of {len(tiles)} tiles)", flush=True)
        return kept

    def tiles(self) -> list[dict]:
        """The mosaic graph's tiles (kept compressed; downloaded again with --refresh)."""
        if self.refresh:
            self.FILE.unlink(missing_ok=True)
        if not self.FILE.exists():
            tiles = self.download()
            self.FILE.parent.mkdir(parents=True, exist_ok=True)
            part = self.FILE.with_suffix(".part")
            with gzip.open(part, "wt", encoding="utf-8") as f:
                json.dump(tiles, f)
            part.rename(self.FILE)
        with gzip.open(self.FILE, "rt", encoding="utf-8") as f:
            return json.load(f)

    def download(self) -> list[dict]:
        """All the tiles, page by page (in EPSG:3857, the WFS's GeoJSON)."""
        tiles: list[dict] = []
        while True:
            params = {
                "SERVICE": "WFS",
                "VERSION": "2.0.0",
                "REQUEST": "GetFeature",
                "TYPENAMES": LAYER,
                "OUTPUTFORMAT": "application/json",
                "COUNT": PAGE,
                "STARTINDEX": len(tiles),
                "SORTBY": "id_tuile",
            }

            def get_page(params: dict = params) -> httpx.Response:
                return netsafe.checked(self.http.get(WFS, params=params))

            response = netsafe.safely(get_page, WFS)
            page = response.json()["features"]
            tiles += page
            if len(page) < PAGE:
                return tiles


def tile_row(tile: dict) -> tuple:
    """A tile's sheet number, title, edition year and outline (GeoJSON text)."""
    properties = tile["properties"]
    return (
        properties["numero"],
        properties["titre"] or properties["numero"],
        properties["annee_edition"],
        json.dumps(tile["geometry"]),
    )
