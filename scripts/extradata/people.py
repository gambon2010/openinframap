"""Fork: extra data (scripts/extra_data.py): the people running France's companies
(extra.person), each with where their main company is, so a search for people needn't look
up the companies: written when their register (inpi_rne_load.py) or the companies
(sirene.py) are imported, whichever comes last."""

from __future__ import annotations

# What the register says of a person.
PERSON_COLUMNS = [
    "last_name",
    "used_name",
    "first_names",
    "born",
    "home_commune",
    "home_postcode",
    "home_town",
]
# The mandates' link to their person (extra.sql), made after loading: checked row by row
# it took 5 minutes.
PERSON_LINK = "company_officer_person_fkey"
NAME_INDEX = "extra_person_words"

# Each person's companies: how many, and the main one's head office (extra.sql).
MAIN_COMPANIES = """
    CREATE TEMP TABLE person_company AS
    SELECT DISTINCT ON (o.person) o.person, c.siret, c.lon, c.lat, c.commune, c.opened,
           c.closed IS NOT NULL AS closed, c.rough
      FROM extra.company_officer o
      JOIN extra.company c ON c.siret / 100000 = o.siren AND c.head_office
     WHERE o.person IS NOT NULL
     ORDER BY o.person, c.closed IS NOT NULL, c.opened DESC NULLS LAST, c.siret
"""
COMPANY_COUNTS = """
    CREATE TEMP TABLE person_count AS
    SELECT person, count(DISTINCT siren) AS companies
      FROM extra.company_officer WHERE person IS NOT NULL GROUP BY person
"""


def forget_people(cur) -> None:
    """extra.person emptied, its index and the mandates' link to it dropped."""
    cur.execute(f"DROP INDEX IF EXISTS extra.{NAME_INDEX}")
    cur.execute(
        f"ALTER TABLE extra.company_officer DROP CONSTRAINT IF EXISTS {PERSON_LINK}"
    )
    cur.execute("TRUNCATE extra.person")


def write_people(conn, cur) -> None:
    """The people in person_known (a temporary table: id, source, PERSON_COLUMNS) into
    extra.person, with their main company, then what forget_people dropped."""
    # Joined on numbers alone, all of France at once: large hashes, not row by row.
    cur.execute("SET LOCAL work_mem = '512MB'")
    # Hashes this large shared between processes can outgrow the database container's
    # shared memory (docker-compose.override.yml, shm_size), and fail.
    cur.execute("SET LOCAL enable_parallel_hash = off")
    cur.execute(MAIN_COMPANIES)
    cur.execute(COMPANY_COUNTS)
    columns = ", ".join(["id", "source", *PERSON_COLUMNS])
    # In name order, so a name's people are read together (their numbers are as good as
    # random: the searches took a quarter longer).
    cur.execute(
        f"""INSERT INTO extra.person ({columns}, companies, siret, lon, lat, commune, opened,
                                      closed, rough)
            SELECT {columns}, coalesce(n.companies, 0), c.siret, c.lon, c.lat, c.commune,
                   c.opened, c.closed, c.rough
              FROM person_known p
              LEFT JOIN person_company c ON c.person = p.id
              LEFT JOIN person_count n ON n.person = p.id
             ORDER BY last_name, first_names, born"""
    )
    cur.execute("DROP TABLE person_known, person_company, person_count")
    conn.commit()
    cur.execute(
        f"""CREATE INDEX {NAME_INDEX} ON extra.person
             USING gin (extra.officer_words(last_name, used_name, first_names))"""
    )
    cur.execute(
        f"""ALTER TABLE extra.company_officer ADD CONSTRAINT {PERSON_LINK}
                FOREIGN KEY (person) REFERENCES extra.person ON DELETE CASCADE"""
    )
    cur.execute("ANALYZE extra.person")
    conn.commit()


def place_people(conn, cur) -> None:
    """The people there already, their companies looked up again (the companies were just
    imported)."""
    cur.execute("SELECT EXISTS (SELECT 1 FROM extra.person)")
    if not cur.fetchone()[0]:
        return
    print("      placing the people running them", flush=True)
    columns = ", ".join(["id", "source", *PERSON_COLUMNS])
    cur.execute(f"CREATE TEMP TABLE person_known AS SELECT {columns} FROM extra.person")
    forget_people(cur)
    write_people(conn, cur)
