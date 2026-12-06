"""Fork: extra data (scripts/extra_data.py): the mandates read from INPI's register
(inpi_rne.py) loaded into the database: the people each once (extra.person), linked to the
companies they run (extra.company_officer)."""

from __future__ import annotations

from pathlib import Path

# A mandate's values, as inpi_rne.py reads them.
COLUMNS = [
    "siren",
    "role",
    "since",
    "last_name",
    "used_name",
    "first_names",
    "born",
    "home_commune",
    "home_postcode",
    "home_town",
    "officer_siren",
    "officer_name",
]
# A person's columns (extra.person).
PERSON_COLUMNS = [
    "last_name",
    "used_name",
    "first_names",
    "born",
    "home_commune",
    "home_postcode",
    "home_town",
]
# What tells people apart: the same person has them all the same, capitals aside
# ("Molsheim", "MOLSHEIM"). Accents count: communes differ by one (Abbécourt, Abbecourt).
# A town's name only without its commune's code and postcode: those tell towns apart.
SAME_PERSON = [
    "upper(last_name)",
    "upper(used_name)",
    "upper(first_names)",
    "born",
    "home_commune",
    "home_postcode",
    "CASE WHEN home_commune IS NULL AND home_postcode IS NULL THEN upper(home_town) END",
]
# A person's number, made from what tells them apart (their key: SAME_PERSON, and their
# company when that's too little), so a person keeps it from one import to the next as
# long as those don't change. 64 bits of its md5: two of 10 million people with the same
# number about once in 300,000 imports, and the import stops then (check_numbers).
PERSON_NUMBER = "('x' || left(md5(person_key), 16))::bit(64)::bigint"
# Made after loading (faster than kept up to date row by row); dropped before.
OFFICER_INDEXES = {
    "extra_company_officer_siren": "extra.company_officer (siren)",
    "extra_company_officer_officer": "extra.company_officer (officer_siren)",
    "extra_company_officer_person": "extra.company_officer (person)",
    "extra_person_words": """extra.person
           USING gin (extra.officer_words(last_name, used_name, first_names))""",
}
# The mandates' link to their person (extra.sql), made after loading too: checked row by
# row it took 5 minutes.
PERSON_LINK = "company_officer_person_fkey"


def load_officers(conn, cur, csv_path: Path, source_id: str) -> None:
    """The CSV file into extra.person and extra.company_officer, replacing what was
    there (only this source fills them), their indexes made again after."""
    columns = ", ".join(COLUMNS)
    create_officer_load(cur)
    with csv_path.open("rb") as f:
        cur.copy_expert(
            f"COPY officer_load ({columns}, updated) FROM STDIN WITH (FORMAT csv)", f
        )
    replace_officers(conn, cur, source_id)


def create_officer_load(cur) -> None:
    """The temporary table the mandates are loaded into: COLUMNS, and their company's
    record's date."""
    cur.execute(
        """CREATE TEMP TABLE officer_load (
               siren integer, role text, since date, last_name text, used_name text,
               first_names text, born text, home_commune text, home_postcode text,
               home_town text, officer_siren integer, officer_name text, updated timestamptz
           )"""
    )


def replace_officers(conn, cur, source_id: str) -> None:
    """officer_load's mandates, in place of those there."""
    number_people(cur)
    for index in OFFICER_INDEXES:
        cur.execute(f"DROP INDEX IF EXISTS extra.{index}")
    cur.execute(
        f"ALTER TABLE extra.company_officer DROP CONSTRAINT IF EXISTS {PERSON_LINK}"
    )
    cur.execute("TRUNCATE extra.company_officer, extra.person")
    person_columns = ", ".join(PERSON_COLUMNS)
    # Each person written as the first of their spellings (capitals) in alphabetical
    # order; stored in name order, so a name's people are read together (their numbers
    # are as good as random: the searches took a quarter longer).
    cur.execute(
        f"""INSERT INTO extra.person (id, source, {person_columns})
            SELECT * FROM (
                SELECT DISTINCT ON (person) person, %s, {person_columns}
                  FROM officer_numbered WHERE person IS NOT NULL
                 ORDER BY person, {person_columns}
            ) spelled
            ORDER BY last_name, first_names, born""",
        (source_id,),
    )
    cur.execute(
        """INSERT INTO extra.company_officer
                  (source, siren, role, since, person, officer_siren, officer_name)
           SELECT DISTINCT %s, siren, role, since, person, officer_siren, officer_name
             FROM officer_numbered""",
        (source_id,),
    )
    cur.execute("DROP TABLE officer_load, officer_numbered")
    conn.commit()
    print("      loaded; indexing", flush=True)
    for index, columns in OFFICER_INDEXES.items():
        cur.execute(f"CREATE INDEX {index} ON {columns}")
    cur.execute(
        f"""ALTER TABLE extra.company_officer ADD CONSTRAINT {PERSON_LINK}
                FOREIGN KEY (person) REFERENCES extra.person ON DELETE CASCADE"""
    )
    cur.execute("ANALYZE extra.person, extra.company_officer")
    conn.commit()


def number_people(cur) -> None:
    """officer_numbered: officer_load's mandates, each with their person's number
    (`person`, none for a company) and key. Without a birth date or first name, too
    little tells people apart: the company does too. A company filed twice in the stock
    (a few in ten thousand) keeps its latest record's mandates."""
    cur.execute(
        f"""CREATE TEMP TABLE officer_numbered AS
            SELECT keyed.*, {PERSON_NUMBER} AS person
              FROM (SELECT o.*, CASE WHEN last_name IS NOT NULL THEN json_build_array(
                               {", ".join(SAME_PERSON)},
                               CASE WHEN born IS NULL OR first_names IS NULL THEN siren END
                           )::text END AS person_key
                      FROM officer_load o
                      JOIN (SELECT siren, max(updated) AS updated FROM officer_load GROUP BY siren) latest
                           USING (siren, updated)) keyed"""
    )
    check_numbers(cur)


def check_numbers(cur) -> None:
    """Stop if two people have the same number: their mandates would be one person's."""
    cur.execute(
        """SELECT count(DISTINCT person_key) - count(DISTINCT person) FROM officer_numbered"""
    )
    shared = cur.fetchone()[0]
    if shared:
        raise SystemExit(
            f"INPI: {shared} people have the same number as another (PERSON_NUMBER in "
            "scripts/extradata/inpi_rne_load.py: take more of the md5)."
        )
