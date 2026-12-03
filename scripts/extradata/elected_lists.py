"""Fork: extra data (elected.py): the municipal councillors' lists in the March 2026
election, from the Ministry of the Interior's files (data.gouv.fr;
docs/plans/archive/elected-officials.md, step 2): each councillor's list's name, its political
label ("nuance": the prefecture's classification of the list, not the person's party;
most small communes' lists have none) and its share of the votes.

Each commune's council was elected in one round, the second when there was one. The
candidates' files say who was on which list (its number on the panels), the results'
files which lists won seats, with what share. A register's councillor is their
commune's candidate of the same names (accents and case left out); namesakes on two
lists of one commune are left unlabelled, never guessed. A replacement since March is
the next candidate on the list, so is matched too, and a community councillor was
elected on their commune's list. Read here (election_candidates), joined as the
mandates are loaded (elected.py: load_mandates, through person_lists' table).
"""

from __future__ import annotations

import csv
import io
import re
from collections.abc import Iterable, Iterator
from pathlib import Path

import httpx

import netsafe

from .france import commune_department

# The files, by the names they're kept as: (dataset, the title their file's starts with).
FIRST_ROUND = "https://www.data.gouv.fr/api/1/datasets/69a24d41280ad1aa5193e487/"
SECOND_ROUND = "https://www.data.gouv.fr/api/1/datasets/69baf36fe88fe6a74f6d21d9/"
FIRST_RESULTS = "https://www.data.gouv.fr/api/1/datasets/69b82a7de5d58cc06ad35ce0/"
SECOND_RESULTS = "https://www.data.gouv.fr/api/1/datasets/69c17fed9f18c7781fd11a14/"
FILES = {
    "candidates-1.csv": (
        FIRST_ROUND,
        "Municipales 2026 - Candidatures - France entière - Tour 1",
    ),
    "candidates-2.csv": (
        SECOND_ROUND,
        "Municipales 2026 - Candidatures - France entière - Tour 2",
    ),
    "results-1.csv": (FIRST_RESULTS, "Municipales 2026 - Résultats - Communes"),
    "results-2.csv": (SECOND_RESULTS, "Municipales 2026 - Résultats - Communes"),
}
ROUNDS = (1, 2)

# What "Liste " is followed by in the labels' wording, left out: "Liste du
# Rassemblement National" is the Rassemblement National ("du": "de le"). "des" is
# "de les": "Liste des Républicains" is Les Républicains'.
LABEL_START = re.compile(r"^Liste (?:de la |de l'|du |de |d')?")
OF_THE = "des "

CANDIDATE_COLUMNS = [
    "commune",
    "last_name",
    "first_name",
    "panel",
    "label",
    "label_wording",
    "list_name",
    "list_votes_pct",
    "elected_round",
]
# A name as both files are compared on: upper case, no accents, words only.
PLAIN = "trim(regexp_replace(upper(public.unaccent({})), '[^A-Z]+', ' ', 'g'))"
# Each candidate's list, by commune and names (PLAIN), but namesakes' on two lists of
# one commune (none guessed).
PERSON_LISTS = f"""
    CREATE TEMP TABLE person_list AS
    SELECT commune, {PLAIN.format("last_name")} AS last_key, {PLAIN.format("first_name")} AS first_key,
           min(label) AS label, min(list_name) AS list_name,
           min(list_votes_pct) AS list_votes_pct, min(elected_round) AS elected_round
      FROM candidate
     GROUP BY 1, 2, 3
    HAVING count(DISTINCT panel) = 1
"""
LABELS = """
    INSERT INTO extra.political_label
    SELECT DISTINCT label, label_wording FROM candidate WHERE label IS NOT NULL
"""


def election_candidates(files: dict[str, Path], areas: list[str]) -> list[tuple]:
    """The candidates of the region's lists that won seats, each with their list
    (CANDIDATE_COLUMNS). The files: FILES' names, downloaded."""
    second_round = communes_of(files["results-2.csv"])
    candidates: list[tuple] = []
    for round_number in ROUNDS:
        lists = read_lists(files[f"results-{round_number}.csv"])
        rows = read_rows(files[f"candidates-{round_number}.csv"])
        deciding = of_deciding_round(rows, round_number, second_round)
        candidates += candidates_of_lists(deciding, round_number, lists, areas)
    return candidates


def listed_file(http: httpx.Client, dataset: str, title: str) -> str:
    """The URL of the dataset's CSV file whose title starts so."""
    listing = netsafe.safely(lambda: netsafe.checked(http.get(dataset)), dataset)
    for resource in listing.json()["resources"]:
        if resource["format"] == "csv" and resource["title"].startswith(title):
            return resource["url"]
    raise SystemExit(
        f"Elected officials: no file titled “{title}…” in {dataset} (the dataset "
        "changed: update FILES in scripts/extradata/elected_lists.py)."
    )


# --- Reading the files ----------------------------------------------------------


def read_rows(path: Path) -> Iterator[dict]:
    """A file's rows, one at a time (the first round's candidates: 145 MB)."""
    with path.open(encoding="utf-8-sig", newline="") as f:
        yield from csv.DictReader(f, delimiter=";")


def communes_of(results: Path) -> set[str]:
    """The communes a results' file has (the second round's: those that had one)."""
    return {row["Code commune"] for row in read_rows(results)}


def read_lists(results: Path) -> dict[tuple[str, str], tuple]:
    """A round's lists that won seats, by commune and panel number."""
    lists: dict[tuple[str, str], tuple] = {}
    for row in read_rows(results):
        lists |= winning_lists(row)
    return lists


def winning_lists(row: dict) -> dict[tuple[str, str], tuple]:
    """A commune's results' lists that won seats on the council, by commune and panel
    number: their label's code, name and share of the votes cast (the columns are
    numbered, one set per list)."""
    found = {}
    number = 1
    while f"Numéro de panneau {number}" in row:
        if (row[f"Sièges au CM {number}"] or "0") != "0":
            key = (row["Code commune"], row[f"Numéro de panneau {number}"])
            found[key] = (
                row[f"Nuance liste {number}"] or None,
                row[f"Libellé de liste {number}"],
                percent(row[f"% Voix/exprimés {number}"]),
            )
        number += 1
    return found


def percent(published: str) -> float | None:
    """ "65,58%" as 65.58."""
    if not published:
        return None
    return float(published.rstrip("%").replace(",", "."))


def of_deciding_round(
    rows: Iterable[dict], round_number: int, second_round: set[str]
) -> Iterator[dict]:
    """A round's candidates in the communes whose council it elected (the second round
    where there was one)."""
    for row in rows:
        if (row["Code circonscription"] in second_round) == (round_number == 2):
            yield row


def label_text(published: str) -> str:
    """A label as a person says it: "Liste divers centre" is "Divers centre"."""
    text = LABEL_START.sub("", published)
    if text.startswith(OF_THE):
        text = "les " + text.removeprefix(OF_THE)
    return text[:1].upper() + text[1:]


def candidates_of_lists(
    rows: Iterable[dict],
    round_number: int,
    lists: dict[tuple[str, str], tuple],
    areas: list[str],
) -> list[tuple]:
    """The candidates of the region's lists that won seats, each with their list
    (CANDIDATE_COLUMNS)."""
    found = []
    for row in rows:
        commune = row["Code circonscription"]
        details = lists.get((commune, row["Numéro de panneau"]))
        if details is None or commune_department(commune) not in areas:
            continue
        label, list_name, votes = details
        wording = label_text(row["Nuance de liste"]) if label else None
        names = (
            row["Nom sur le bulletin de vote"],
            row["Prénom sur le bulletin de vote"],
        )
        panel = row["Numéro de panneau"]
        found.append(
            (commune, *names, panel, label, wording, list_name, votes, round_number)
        )
    return found


# --- For the join --------------------------------------------------------------------


def make_person_lists(cur, candidates: list[tuple]) -> None:
    """The candidates into the temporary table person_list (PERSON_LISTS), their labels'
    wording replacing extra.political_label's."""
    buffer = io.StringIO()
    csv.writer(buffer).writerows(candidates)
    buffer.seek(0)
    columns = ", ".join(CANDIDATE_COLUMNS)
    cur.execute(
        """CREATE TEMP TABLE candidate (commune text, last_name text, first_name text,
               panel text, label text, label_wording text, list_name text,
               list_votes_pct real, elected_round smallint)"""
    )
    cur.copy_expert(f"COPY candidate ({columns}) FROM STDIN WITH (FORMAT csv)", buffer)
    cur.execute("TRUNCATE extra.political_label")
    cur.execute(LABELS)
    cur.execute(PERSON_LISTS)
    cur.execute("ANALYZE person_list")
    cur.execute("DROP TABLE candidate")
