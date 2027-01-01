"""Fork: osm_objects.py: the rows it makes (compressed CSV files) into the database:
osm_object, and the search's osm_named_way, osm_numbered_point and osm_ref_way, each
replaced whole."""

import gzip
from pathlib import Path

from osm_markers import LOAD_MARKERS, LOAD_REF_WAYS
from osm_named_ways import LOAD_NAMED_WAYS

# The files of rows, in an extract's folder (osm_objects.py: rows_folder).
OBJECTS_FILE, MEMBERS_FILE = "objects.csv.gz", "members.csv.gz"
NAMED_WAYS_FILE = "named-ways.csv.gz"
MARKERS_FILE = "markers.csv.gz"

# What needs an object's shape (its outline or line): the interiors' pieces, places
# and sites; a building's outline comes from the background map, a point of
# interest's point is enough.
SHAPED = ("indoor", "place", "site")


def load_objects(connection, rows: Path) -> int:
    """osm_object replaced by the rows in `rows`, in one transaction, a point inside
    each; an object exported twice (a closed way as a line and an area) kept once, as
    an area; a group's shape made of its members' (relation, member, shape); how
    many. Its shape kept only where something needs it (SHAPED)."""
    with connection, connection.cursor() as cur:
        cur.execute(
            """CREATE TEMP TABLE object_in (osm_id text, name text, "is" text[], site_key text,
                                            tags jsonb, shape text)"""
        )
        cur.execute(
            "CREATE TEMP TABLE member_in (relation text, member text, shape text)"
        )
        copy_rows(cur, "object_in", rows / OBJECTS_FILE)
        copy_rows(cur, "member_in", rows / MEMBERS_FILE)
        cur.execute(GROUP_SHAPES)
        cur.execute("TRUNCATE osm_object")
        cur.execute(OBJECTS, (list(SHAPED),))
        count = cur.rowcount
        cur.execute("ANALYZE osm_object")
        load_named_ways(cur, rows)
        load_markers(cur, rows)
    return count


def load_named_ways(cur, rows: Path) -> None:
    """osm_named_way replaced by the search's named pieces in `rows`."""
    cur.execute(
        """CREATE TEMP TABLE named_way_in (osm_id text, name text, kind text, type text,
                                           structure text, structure_name text, ele text,
                                           shape text)"""
    )
    copy_rows(cur, "named_way_in", rows / NAMED_WAYS_FILE)
    cur.execute("TRUNCATE osm_named_way")
    cur.execute(LOAD_NAMED_WAYS)
    print(
        f"{cur.rowcount:,} named streets, waters, bridges, peaks and passes (pieces)."
    )
    cur.execute("ANALYZE osm_named_way")


def load_markers(cur, rows: Path) -> None:
    """osm_numbered_point and osm_ref_way replaced by the markers and numbered ways in `rows`."""
    cur.execute(
        """CREATE TEMP TABLE marker_in (osm_id text, kind text, road text, number text,
                                        name text, shape text)"""
    )
    copy_rows(cur, "marker_in", rows / MARKERS_FILE)
    cur.execute("TRUNCATE osm_numbered_point, osm_ref_way")
    cur.execute(LOAD_MARKERS)
    print(f"{cur.rowcount:,} distance markers, level crossings and motorway exits.")
    cur.execute(LOAD_REF_WAYS)
    print(f"{cur.rowcount:,} numbered roads' and railways' pieces.")
    cur.execute("ANALYZE osm_numbered_point")
    cur.execute("ANALYZE osm_ref_way")


def copy_rows(cur, table: str, file: Path) -> None:
    """A compressed CSV file's rows into a temp table."""
    with gzip.open(file, "rt", encoding="utf-8") as f:
        cur.copy_expert(f"COPY {table} FROM STDIN WITH (FORMAT csv)", f)


# A group's shape (osm_groups.py): its members' areas merged, and the areas its open
# lines close; else its lines (a trench drawn in pieces).
GROUP_SHAPES = """
    CREATE TEMP TABLE group_shape AS
    SELECT relation, CASE
               WHEN areas IS NULL AND closed IS NULL THEN lines
               WHEN areas IS NULL THEN closed
               WHEN closed IS NULL THEN areas
               ELSE ST_Union(areas, closed) END AS g
      FROM (SELECT relation, areas, lines, nullif(ST_BuildArea(lines), 'POLYGON EMPTY'::geometry) AS closed
              FROM (SELECT relation,
                           ST_Union(g) FILTER (WHERE ST_Dimension(g) = 2) AS areas,
                           ST_Union(g) FILTER (WHERE ST_Dimension(g) = 1) AS lines
                      FROM (SELECT relation,
                                   ST_Transform(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(shape), 4326)), 3857) AS g
                              FROM member_in) AS member
                     GROUP BY relation) AS by_group) AS built
"""

OBJECTS = """
    INSERT INTO osm_object (osm_id, name, "is", site_key, tags, point, geometry)
    SELECT DISTINCT ON (osm_id) osm_id, NULLIF(name, ''), "is", NULLIF(site_key, ''), tags,
           ST_PointOnSurface(g),
           CASE WHEN "is" && %s THEN g END
      FROM (SELECT o.*, coalesce(gs.g, ST_Transform(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(nullif(o.shape, '')), 4326)), 3857)) AS g
              FROM object_in o LEFT JOIN group_shape gs ON gs.relation = o.osm_id) AS o
     WHERE g IS NOT NULL AND NOT ST_IsEmpty(g)
     ORDER BY osm_id, ST_Dimension(g) DESC
"""
