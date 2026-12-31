"""Fork: extra data (scripts/extra_data.py): the people and companies running France's
companies, from INPI's national business register (RNE;
docs/plans/archive/company-officers.md).

INPI publishes the register's stock as one zip of JSON files on an FTP server (a login
from data.inpi.fr, kept in data/local/inpi-login.txt): 5,470 files of 5,000 companies,
177 GB unzipped. What's kept of them goes through one CSV file (inpi_rne_read.py) into the
database by one COPY (inpi_rne_load.py). The roles' labels come from the Annuaire des
entreprises (the State's company directory, its search-infra repository, MIT). The annual
accounts' stock is downloaded beside it and kept for later, not imported (the owner's
wish).
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import ClassVar

import psycopg2.extras

import data_folders
import netsafe

from .base import EXTRA_DIR, downloaded_on
from .france import FrenchSource
from .inpi_rne_load import SOLE_TRADER, load_officers
from .inpi_rne_read import write_officers

SERVER = "ftp://www.inpi.net/"
LOGIN_FILE = data_folders.LOCAL_DIR / "inpi-login.txt"
# The stocks on the server, newest by the date in their name
# ("stock_RNE_formalites_NIVEAU1_20260304_1400.zip").
OFFICERS_STOCK = re.compile(r"^stock_RNE_formalites_.*\.zip$")
ACCOUNTS_STOCK = re.compile(r"^stock_RNE_comptes_annuels_.*\.zip$")
ROLES = "https://raw.githubusercontent.com/annuaire-entreprises-data-gouv-fr/search-infra/main/helpers/labels/roles_dirigeants.json"
SOLE_TRADER_LABEL = "Entrepreneur individuel"


class InpiOfficers(FrenchSource):
    """The people and companies running France's companies (INPI's RNE)."""

    id = "fr-inpi-rne"
    name = "RNE: the officers of France's companies (INPI)"
    licence = "Licence Ouverte (INPI)"
    attribution = "INPI (Registre national des entreprises)"
    url = "https://data.inpi.fr/"
    FOLDER = EXTRA_DIR / "fr-inpi-rne"

    CHOICES: ClassVar[dict[str, tuple[str, list[str]]]] = {
        "officers": (
            "Companies' officers: managers, presidents, directors (INPI's register)",
            ["officers"],
        ),
    }

    def offer(self, region: dict) -> list[tuple[str, str, str]]:
        if not self.involved(region):
            return []
        kept = newest(self.FOLDER, OFFICERS_STOCK)
        if kept:
            cost = f"downloaded {downloaded_on(kept)}"
        elif LOGIN_FILE.exists():
            cost = "15 GB, and 4 GB of annual accounts kept for later"
        else:
            cost = f"needs a data.inpi.fr login in {LOGIN_FILE}"
        return [
            (
                "officers",
                self.CHOICES["officers"][0],
                f"{cost}; about 6 GB in the database for all of France",
            )
        ]

    def run(self, conn, cur, areas: list[str], only: list[str] | None = None) -> int:
        if only and not any(word in "officers" for word in only):
            return 0
        print(f"    companies' officers (INPI), {len(areas)} département(s)")
        stock = self.download()
        import_roles(conn, cur)
        csv_path = self.FOLDER / "officers.csv"
        try:
            kept = write_officers(stock, csv_path, areas)
            print(f"      {kept} mandates", flush=True)
            load_officers(conn, cur, csv_path, self.id)
        finally:
            csv_path.unlink(missing_ok=True)  # made again from the zip
        cur.execute("SELECT count(*) FROM extra.company_officer")
        return cur.fetchone()[0]

    def download(self) -> Path:
        """The newest officers' stock (kept; the server's newest again with
        --refresh) and the annual accounts' beside it; the officers' zip."""
        self.FOLDER.mkdir(parents=True, exist_ok=True)
        kept = newest(self.FOLDER, OFFICERS_STOCK)
        if kept and not self.refresh:
            print(f"      the download of {downloaded_on(kept)}")
            return kept
        login = read_login()
        names = [Path(name).name for name in netsafe.list_ftp_folder(SERVER, login)]
        stocks = {}
        for pattern in (OFFICERS_STOCK, ACCOUNTS_STOCK):
            name = newest_name(names, pattern)
            if name is None:
                raise SystemExit(
                    f"INPI: no file like “{pattern.pattern}” on {SERVER} (the server "
                    "changed: update scripts/extradata/inpi_rne.py)."
                )
            print(f"      {name}", flush=True)
            netsafe.fetch_ftp_file(SERVER + name, self.FOLDER / name, login)
            stocks[pattern] = self.FOLDER / name
        return stocks[OFFICERS_STOCK]


def read_login() -> tuple[str, str]:
    """INPI's FTP login (data.inpi.fr → "Accès au serveur SFTP – Entreprises"), from
    data/local/inpi-login.txt: "user=..." and "password=..." lines."""
    if not LOGIN_FILE.exists():
        raise SystemExit(
            f"INPI: no login in {LOGIN_FILE}. Ask for the register's access on "
            "data.inpi.fr (Accès au serveur SFTP – Entreprises), then write its user "
            "and password there as user=... and password=... lines."
        )
    values = dict(
        line.split("=", 1)
        for line in LOGIN_FILE.read_text().splitlines()
        if "=" in line
    )
    return values["user"].strip(), values["password"].strip()


def newest(folder: Path, pattern: re.Pattern[str]) -> Path | None:
    """The newest complete file in the folder whose name matches, if any (no folder
    before the first download)."""
    name = newest_name([path.name for path in folder.glob("*")], pattern)
    return folder / name if name else None


def newest_name(names: list[str], pattern: re.Pattern[str]) -> str | None:
    """The newest of the names matching (their dates sort as text), if any."""
    matching = sorted(name for name in names if pattern.match(name))
    return matching[-1] if matching else None


def import_roles(conn, cur) -> None:
    """The roles' codes and labels, replacing those there."""
    data = netsafe.fetch(ROLES)
    if data is None:
        raise SystemExit(f"INPI: the roles' labels are gone from {ROLES}.")
    cur.execute("TRUNCATE extra.officer_role")
    labels = {**json.loads(data), SOLE_TRADER: SOLE_TRADER_LABEL}
    psycopg2.extras.execute_values(
        cur, "INSERT INTO extra.officer_role VALUES %s", list(labels.items())
    )
    conn.commit()
