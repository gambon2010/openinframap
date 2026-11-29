"""Fork: the database the scripts read and write when not told otherwise (--db-url):
the one Docker Compose runs, as the build makes it (lib/common.sh: DB_USER, DB_NAME)."""

DEFAULT_URL = "postgresql://osm:osm@localhost:5432/osm"
