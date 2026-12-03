"""Fork: extra data (scripts/extra_data.py): Géorisques: French classified installations (ICPE), Seveso sites among them."""

import gzip
import json
import time
from typing import ClassVar

import httpx
import psycopg2
import psycopg2.extras

import netsafe

from .base import EXTRA_DIR, downloaded_on, remove_osm_duplicates
from .france import FrenchSource


class GeorisquesICPE(FrenchSource):
    """French "installations classées pour la protection de l'environnement" (ICPE):
    industrial sites, quarries, wind farms and large livestock farms regulated for
    their risks or pollution, Seveso sites among them, from Géorisques' API."""

    id = "fr-georisques-icpe"
    name = "Géorisques: French classified installations (ICPE)"
    # Géorisques data is published under Licence Ouverte; no page states it for the
    # API itself.
    licence = "Licence Ouverte 2.0 (Etalab)"
    attribution = "Géorisques (French Ministry of Ecological Transition, BRGM)"
    url = "https://www.georisques.gouv.fr"
    API = "https://georisques.gouv.fr/api/v1/installations_classees"
    PAGE_SIZE = 1000  # the most the API accepts
    CACHE = EXTRA_DIR / "georisques-icpe"
    refresh = False

    CHOICES: ClassVar[dict[str, tuple[str, list[str]]]] = {
        "icpe": (
            "Classified installations, Seveso sites among them (Géorisques ICPE)",
            ["icpe"],
        ),
    }

    def offer(self, region: dict) -> list[tuple[str, str, str]]:
        involved = self.involved(region)
        if not involved:
            return []
        saved = self.CACHE / "all.json.gz"
        where = (
            "all of France"
            if involved >= self.NATIONAL_FROM
            else f"{involved} département(s)"
        )
        if saved.exists():
            cost = f"downloaded {downloaded_on(saved)}, no download needed"
        elif involved >= self.NATIONAL_FROM:
            cost = "~40,000 sites, ~3 minutes to download"
        else:
            cost = "a few hundred sites each, seconds"
        return [("icpe", self.CHOICES["icpe"][0], f"{where}: {cost}")]

    def fetch(self, department: str | None) -> list[dict]:
        """All the sites of a département (or of France), page by page."""
        params: dict[str, int | str] = {"page_size": self.PAGE_SIZE}
        if department:
            params["departement"] = department
        rows: list[dict] = []
        page, pages = 1, 1
        while page <= pages:
            query = {**params, "page": page}

            def get_page(query: dict = query) -> httpx.Response:
                return netsafe.checked(self.http.get(self.API, params=query))

            response = netsafe.safely(
                get_page,
                self.API,
                retries=3,
                pause=10,
                report=True,
            )
            body = response.json()
            rows += body.get("data") or []
            pages = body.get("total_pages") or 0
            page += 1
        return rows

    def sites(self, areas: list[str]) -> list[dict]:
        """The downloaded sites covering `areas` (kept in data/downloads/extra/georisques-icpe/)."""
        national = len(areas) >= self.NATIONAL_FROM
        # A national download covers any smaller region too (sites outside it are
        # left out by the region outline).
        everything = self.CACHE / "all.json.gz"
        scopes = (
            ["all"] if national or (everything.exists() and not self.refresh) else areas
        )
        rows: list[dict] = []
        for scope in scopes:
            path = self.CACHE / f"{scope}.json.gz"
            if self.refresh:
                path.unlink(missing_ok=True)
            if path.exists():
                print(
                    f"      {scope}: using the download from {downloaded_on(path)}",
                    flush=True,
                )
            else:
                started = time.monotonic()
                data = self.fetch(None if scope == "all" else scope)
                self.CACHE.mkdir(parents=True, exist_ok=True)
                with gzip.open(path.with_suffix(".part"), "wt", encoding="utf-8") as f:
                    json.dump(data, f)
                path.with_suffix(".part").rename(path)
                print(
                    f"      {scope}: downloaded {len(data)} sites in {time.monotonic() - started:.0f} s",
                    flush=True,
                )
            with gzip.open(path, "rt", encoding="utf-8") as f:
                rows += json.load(f)
        return rows

    @staticmethod
    def category(row: dict) -> str:
        seveso = row.get("statutSeveso") or ""
        if "haut" in seveso:
            return "seveso_high"
        if "bas" in seveso:
            return "seveso_low"
        if row.get("eolienne"):
            return "wind"
        if row.get("carriere"):
            return "quarry"
        if row.get("bovins") or row.get("porcs") or row.get("volailles"):
            return "livestock"
        return "industry"

    def run(self, conn, cur, areas: list[str], only: list[str] | None = None) -> int:
        if only and not any(word in "icpe" for word in only):
            return 0
        print("    installations classées")
        rows = self.sites(areas)
        values = [site_values(row) for row in rows if is_operating(row)]
        replaced, kept = self.replace_sites(cur, values)
        duplicates = remove_osm_duplicates(cur, self.id, "icpe")
        self.duplicates += duplicates
        self.duplicates_by["icpe"] = duplicates
        conn.commit()
        print(
            f"      kept {kept - duplicates} operating sites inside the region (of {len(rows)} records;"
            f" replacing {replaced}); left out {duplicates} already in OpenStreetMap",
            flush=True,
        )
        return kept - duplicates

    def replace_sites(self, cur, values: list[tuple]) -> tuple[int, int]:
        """The previous import replaced by these sites (site_values), those inside the
        region: (how many replaced, how many kept)."""
        cur.execute(
            "CREATE TEMP TABLE IF NOT EXISTS extra_icpe (name text, details jsonb, updated date, lon float, lat float)"
        )
        cur.execute("TRUNCATE extra_icpe")
        psycopg2.extras.execute_values(
            cur, "INSERT INTO extra_icpe VALUES %s", values, page_size=5000
        )
        cur.execute(
            "DELETE FROM extra.facility WHERE source = %s AND kind = 'icpe'", (self.id,)
        )
        replaced = cur.rowcount
        cur.execute(
            """INSERT INTO extra.facility (source, kind, name, details, updated, geometry)
               SELECT %s, 'icpe', name, details, updated, g
                 FROM (SELECT *, ST_Transform(ST_SetSRID(ST_MakePoint(lon, lat), 4326), 3857) AS g FROM extra_icpe) s
                WHERE EXISTS (SELECT 1 FROM extra_region r WHERE ST_Intersects(r.geom, s.g))""",
            (self.id,),
        )
        return replaced, cur.rowcount


# How many of a site's activities its card lists.
ACTIVITIES_SHOWN = 6


def is_operating(row: dict) -> bool:
    """Whether a record is an operating site with a place. The records are only of
    the two regulated regimes (authorisation, registration); left out: closing sites
    (and the 80,000 lower-tier declarations, which the download doesn't hold)."""
    operating = (row.get("etatActivite") or "").startswith("En exploitation")
    placed = row.get("longitude") is not None and row.get("latitude") is not None
    return operating and placed


def site_values(row: dict) -> tuple:
    """A site as extra_icpe's row: name, details (JSON), updated, longitude, latitude."""
    updated = (row.get("date_maj") or "")[:10] or None
    details = json.dumps(site_details(row))
    return (
        row.get("raisonSociale"),
        details,
        updated,
        row["longitude"],
        row["latitude"],
    )


def site_details(row: dict) -> dict:
    """What the site's card shows: those it has."""
    inspections = sorted(
        i.get("dateInspection") or "" for i in row.get("inspections") or []
    )
    last_inspection = inspections[-1] if inspections and inspections[-1] else None
    every = {
        "category": GeorisquesICPE.category(row),
        "seveso": row.get("statutSeveso"),
        "regime": row.get("regime"),
        "status": row.get("etatActivite"),
        "ied": row.get("ied") or None,
        "national_priority": row.get("prioriteNationale") or None,
        "naf": row.get("codeNaf"),
        "commune": row.get("commune"),
        "activities": activities(row) or None,
        "inspections": len(inspections) or None,
        "last_inspection": last_inspection,
        "aiot": row.get("codeAIOT"),
    }
    return {name: value for name, value in every.items() if value}


def activities(row: dict) -> list[str]:
    """The site's first activities, each with its quantity ("Liquides inflammables
    (1500 t)")."""
    named = [
        a for a in (row.get("rubriques") or [])[:ACTIVITIES_SHOWN] if a.get("nature")
    ]
    return [activity(a) for a in named]


def activity(rubrique: dict) -> str:
    """An activity and its quantity, if it has one."""
    if not rubrique.get("quantiteTotale"):
        return rubrique["nature"]
    unit = rubrique.get("unite") or ""
    quantity = f"{float(rubrique['quantiteTotale']):g} {unit}".strip()
    return f"{rubrique['nature']} ({quantity})"
