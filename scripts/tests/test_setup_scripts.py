"""The setup scripts themselves (build-region.sh, import-db.sh, export-db.sh,
start.sh, launch.sh), run for real but in a sandbox: a copy of the scripts in a
temporary folder (so they write their data/ and web/.env there), with fake
`docker`, `curl`, terminals and browsers (tests/fakes/) that log what they're asked
to do and never touch Docker, the database or the network.

What they check: options and help, refusing bad input early, and the safety rules
(nothing is wiped before the user agrees and the export checks out; My layers are
saved before a wipe). A real build is the opt-in test at the end.
"""

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

import fake_pmtiles
import pytest
from conftest import BUILD_SCRIPT, SCRIPTS

REPO = SCRIPTS.parent
# Where the real build test finds downloads already made (scripts/data_folders.py).
REPO_SOURCES = REPO / "data" / "sources"
FAKES = Path(__file__).parent / "fakes"
RECORDED = [
    "xdg-open",
    "open",
    "ptyxis",
    "gnome-terminal",
    "konsole",
    "xterm",
    "osmium",
    "npm",
    "notify-send",
]


class Sandbox:
    def __init__(self, root: Path):
        self.root = root
        self.log = root / "calls.log"
        shutil.copytree(
            SCRIPTS,
            root / "scripts",
            ignore=shutil.ignore_patterns("tests", "__pycache__", ".venv"),
        )
        for folder in ("schema", "imposm"):
            shutil.copytree(
                REPO / folder,
                root / folder,
                ignore=shutil.ignore_patterns("__pycache__"),
            )
        # The interiors' loader in the backend (lib/db.sh's LOADER_CODE: the import's
        # fingerprint reads it).
        shutil.copytree(
            REPO / "web-backend" / "src" / "fork" / "indoor",
            root / "web-backend" / "src" / "fork" / "indoor",
            ignore=shutil.ignore_patterns("__pycache__"),
        )
        (root / "web").mkdir()
        (root / "home").mkdir()
        bin_dir = root / "bin"
        bin_dir.mkdir()
        (bin_dir / "docker").symlink_to(FAKES / "docker")
        (bin_dir / "curl").symlink_to(FAKES / "curl")
        (bin_dir / "uv").symlink_to(FAKES / "uv")
        for name in RECORDED:
            (bin_dir / name).symlink_to(FAKES / "recorder")
        self.log.touch()
        self.env = {
            "PATH": f"{bin_dir}:{os.environ['PATH']}",
            "HOME": str(root / "home"),
            "FAKE_LOG": str(self.log),
            "TERM": "dumb",
            "LANG": "C.UTF-8",
            # The fake curl has no internet: don't wait long for it to come back.
            "NET_WAIT_SECONDS": "1",
            "NET_CHECK_EVERY": "1",
            # The scripts' own Python (the fake uv runs it): the one the tests run in.
            "FAKE_UV_PYTHON": sys.executable,
        }

    def run(
        self, script: str, *args: str, answers: str = "", **env: str
    ) -> subprocess.CompletedProcess:
        return subprocess.run(
            ["bash", str(self.root / "scripts" / script), *args],
            input=answers,
            capture_output=True,
            text=True,
            cwd=self.root,
            env={**self.env, **env},
            timeout=60,
            check=False,  # the tests look at the exit code
        )

    def calls(self) -> list[list[str]]:
        return [json.loads(line) for line in self.log.read_text().splitlines()]

    def docker_calls(self, *words: str) -> list[list[str]]:
        """Fake docker calls containing all these words."""
        return [
            c for c in self.calls() if c[:1] != ["curl"] and all(w in c for w in words)
        ]

    def wiped(self) -> bool:
        return bool(self.docker_calls("down", "-v"))


@pytest.fixture
def sandbox(tmp_path):
    return Sandbox(tmp_path)


def answers(**values) -> str:
    return json.dumps(values)


# --- Every script ---------------------------------------------------------------

SCRIPT_NAMES = [
    "build-region.sh",
    "import-db.sh",
    "export-db.sh",
    "start.sh",
    "launch.sh",
    "offline-maps.sh",
    "number-towers.sh",
    "rebuild-sql.sh",
]


@pytest.mark.parametrize(
    "script",
    [*SCRIPT_NAMES, *(f"lib/{p.name}" for p in sorted((SCRIPTS / "lib").glob("*.sh")))],
)
def test_syntax(script):
    subprocess.run(["bash", "-n", str(SCRIPTS / script)], check=True)


@pytest.mark.parametrize(
    "script", ["build-region.sh", "import-db.sh", "export-db.sh", "offline-maps.sh"]
)
def test_help(sandbox, script):
    result = sandbox.run(script, "--help")
    assert result.returncode == 0
    assert "bash scripts/" in result.stdout or "Usage" in result.stdout
    assert sandbox.calls() == []  # --help does nothing else


@pytest.mark.parametrize(
    "script", ["build-region.sh", "import-db.sh", "export-db.sh", "offline-maps.sh"]
)
def test_unknown_option(sandbox, script):
    result = sandbox.run(script, "--frobnicate")
    assert result.returncode != 0
    assert "Unknown option" in result.stderr + result.stdout
    assert not sandbox.wiped()


# --- build-region.sh --------------------------------------------------------------


@pytest.mark.parametrize(
    "option, value, message",
    [
        ("--basemap", "huge", "--basemap must be full or none"),
        ("--satellite", "regional", "Unknown option: --satellite"),
    ],
)
def test_build_refuses_bad_values_before_doing_anything(
    sandbox, option, value, message
):
    result = sandbox.run(
        "build-region.sh", "--region", "luxembourg", "--yes", option, value
    )
    assert result.returncode != 0
    assert message in result.stderr + result.stdout
    assert sandbox.calls() == []


def test_build_unattended_needs_a_region(sandbox):
    result = sandbox.run("build-region.sh", "--yes")
    assert result.returncode != 0
    assert "--yes needs --region or --pbf" in result.stderr + result.stdout
    assert not sandbox.wiped()


def test_build_with_a_missing_file(sandbox):
    result = sandbox.run("build-region.sh", "--pbf", "nowhere.osm.pbf", "--yes")
    assert result.returncode != 0
    assert "File not found" in result.stderr + result.stdout
    assert not sandbox.wiped()


def test_build_without_docker_running(sandbox):
    (sandbox.root / "bin" / "docker").unlink()
    (sandbox.root / "bin" / "docker").write_text("#!/bin/sh\nexit 1\n")
    (sandbox.root / "bin" / "docker").chmod(0o755)
    result = sandbox.run("build-region.sh", "--region", "luxembourg", "--yes")
    assert result.returncode != 0
    assert "Docker" in result.stderr + result.stdout


def test_build_offline_with_an_unknown_region(sandbox):
    # No Geofabrik index (curl fails): the region can't be looked up, nothing is wiped.
    result = sandbox.run("build-region.sh", "--region", "atlantis", "--yes")
    assert result.returncode != 0
    assert not sandbox.wiped()


# --- import-db.sh -----------------------------------------------------------------


def make_export(sandbox: Sandbox, region="luxembourg", damaged=False) -> Path:
    exports = sandbox.root / "data" / "map" / "exports"
    exports.mkdir(parents=True, exist_ok=True)
    dump = exports / f"{region}.oimdb"
    dump.write_bytes(b"pretend this is a pg_dump")
    sha = hashlib.sha256(dump.read_bytes()).hexdigest()
    manifest = {
        "region_id": region,
        "region_name": region.title(),
        "osm_timestamp": "2026-10-01T00:00:00Z",
        "exported_at": "2026-10-02T00:00:00Z",
        "schema_hash": "",
        "extra_data": "",
        "size": dump.stat().st_size,
        "sha256": "0" * 64 if damaged else sha,
    }
    (exports / f"{region}.json").write_text(json.dumps(manifest, indent=2))
    return dump


def test_import_needs_a_file(sandbox):
    result = sandbox.run("import-db.sh")
    assert result.returncode != 0
    assert "Usage" in result.stderr + result.stdout


def test_import_of_a_missing_export(sandbox):
    result = sandbox.run("import-db.sh", "data/map/exports/nowhere.oimdb")
    assert result.returncode != 0
    assert "Export not found" in result.stderr + result.stdout


def test_import_without_its_description(sandbox):
    dump = make_export(sandbox)
    dump.with_suffix(".json").unlink()
    result = sandbox.run("import-db.sh", str(dump))
    assert "description is missing" in result.stderr + result.stdout
    assert not sandbox.wiped()


def test_a_damaged_export_is_refused_before_the_database_is_wiped(sandbox):
    dump = make_export(sandbox, damaged=True)
    result = sandbox.run("import-db.sh", str(dump), "--yes", FAKE_DB_EXISTS="1")
    assert result.returncode != 0
    assert "damaged" in result.stderr + result.stdout
    assert not sandbox.wiped()


def test_import_asks_before_replacing_the_database(sandbox):
    dump = make_export(sandbox)
    result = sandbox.run(
        "import-db.sh",
        str(dump),
        answers="n\n",
        FAKE_DB_EXISTS="1",
        FAKE_DB_ANSWERS=answers(region_name="France"),
    )
    assert result.returncode != 0
    assert "nothing was changed" in result.stderr + result.stdout
    assert not sandbox.wiped()


def test_import(sandbox):
    dump = make_export(sandbox)
    basemap = sandbox.root / "data" / "map" / "offline-maps"
    basemap.mkdir(parents=True)
    fake_pmtiles.write(basemap / "world.sat-overview.pmtiles", 0, 8)
    db = answers(
        **{
            "to_regclass('userdata.app_user') IS NOT NULL": "t",
            "count(*) FROM userdata.save": "3",  # there are My layers to keep
            "region_name": "France",
        }
    )
    result = sandbox.run(
        "import-db.sh", str(dump), "--yes", FAKE_DB_EXISTS="1", FAKE_DB_ANSWERS=db
    )
    assert result.returncode == 0, result.stderr + result.stdout
    calls = sandbox.calls()

    def first(*words):
        return next(i for i, c in enumerate(calls) if all(w in c for w in words))

    # My layers are saved before the wipe, the restore comes after it.
    assert (
        first("pg_dump", "userdata")
        < first("down", "-v")
        < first("pg_restore", "--exit-on-error")
    )
    assert (sandbox.root / "data" / "local" / "userdata" / "userdata.dump").exists()
    # The satellite imagery copied along is in the map's imagery list.
    listed = json.loads(
        (sandbox.root / "data" / "map" / "offline-maps" / "imagery.json").read_text()
    )
    assert [i["file"] for i in listed] == ["world.sat-overview"]
    # The tile server is recreated so it doesn't serve the old data's tiles.
    assert sandbox.docker_calls("up", "--force-recreate", "tegola")


# --- export-db.sh -----------------------------------------------------------------


def test_export_without_a_database(sandbox):
    result = sandbox.run("export-db.sh", "--yes", "--no-docker-images")
    assert result.returncode != 0
    assert "no map database" in result.stderr + result.stdout


def test_export_of_an_unfinished_build(sandbox):
    result = sandbox.run(
        "export-db.sh", "--yes", "--no-docker-images", FAKE_DB_EXISTS="1"
    )
    assert result.returncode != 0
    assert "never finished" in result.stderr + result.stdout


def test_export_of_an_incomplete_database(sandbox):
    db = {"'region_id'": "luxembourg", "to_regclass(name)": "search_feature"}
    result = sandbox.run(
        "export-db.sh",
        "--yes",
        "--no-docker-images",
        FAKE_DB_EXISTS="1",
        FAKE_DB_ANSWERS=answers(**db),
    )
    assert result.returncode != 0
    assert "incomplete (missing: search_feature)" in result.stderr
    assert not sandbox.docker_calls("pg_dump")


def test_export(sandbox):
    db = answers(
        **{
            "key = 'region_id'": "luxembourg",
            "key = 'region_name'": "Luxembourg",
            "key = 'osm_timestamp'": "2026-10-01T00:00:00Z",
            "pg_database_size": "1000000",
        }
    )
    result = sandbox.run(
        "export-db.sh",
        "--yes",
        "--no-docker-images",
        FAKE_DB_EXISTS="1",
        FAKE_DB_ANSWERS=db,
    )
    assert result.returncode == 0, result.stderr + result.stdout
    dump = sandbox.root / "data" / "map" / "exports" / "luxembourg.oimdb"
    manifest = json.loads(dump.with_suffix(".json").read_text())
    assert manifest["region_id"] == "luxembourg"
    assert manifest["sha256"] == hashlib.sha256(dump.read_bytes()).hexdigest()
    assert manifest["size"] == dump.stat().st_size
    # Every data schema, My layers and extra data included.
    dumps = sandbox.docker_calls("pg_dump")
    assert dumps and all(
        f in dumps[0] for f in ("public", "countries", "stats", "extra", "userdata")
    )
    assert not sandbox.wiped()


def test_an_export_imports_back(sandbox):
    """What export-db.sh writes passes import-db.sh's checks."""
    db = answers(
        **{
            "key = 'region_id'": "luxembourg",
            "key = 'region_name'": "Luxembourg",
            "pg_database_size": "1000",
        }
    )
    assert (
        sandbox.run(
            "export-db.sh",
            "--yes",
            "--no-docker-images",
            FAKE_DB_EXISTS="1",
            FAKE_DB_ANSWERS=db,
        ).returncode
        == 0
    )
    result = sandbox.run(
        "import-db.sh", "data/map/exports/luxembourg.oimdb", "--yes", FAKE_DB_ANSWERS=db
    )
    assert result.returncode == 0, result.stderr + result.stdout
    assert "damaged" not in result.stderr


# --- start.sh ---------------------------------------------------------------------


def test_start_without_a_database(sandbox):
    result = sandbox.run("start.sh")
    assert result.returncode != 0
    assert "launch.sh" in result.stderr + result.stdout


def test_start(sandbox):
    db = answers(
        **{"key = 'region_name'": "Luxembourg", "key = 'region_id'": "luxembourg"}
    )
    # Backend and frontend already answer: nothing to open in a terminal; the browser opens.
    result = sandbox.run(
        "start.sh", FAKE_DB_EXISTS="1", FAKE_DB_ANSWERS=db, FAKE_PORTS_UP="8001 5173"
    )
    assert result.returncode == 0, result.stderr + result.stdout
    assert sandbox.docker_calls("up", "db")
    assert sandbox.docker_calls("up", "tegola")
    # The gate (the way in from the network) is started, and the browser opened on
    # the dev server, in the background: give it a moment to be called.
    assert sandbox.docker_calls("up", "gate")
    # Each build's replaced images removed: this project's only, by its label.
    assert sandbox.docker_calls(
        "image", "prune", "label=com.docker.compose.project=oimtest"
    )
    assert sandbox.docker_calls("builder", "prune", "--max-used-space")
    for _ in range(50):
        if ["xdg-open", "http://localhost:5173"] in sandbox.calls():
            break
        time.sleep(0.1)
    assert ["xdg-open", "http://localhost:5173"] in sandbox.calls()
    assert not sandbox.wiped()


def test_start_serves_satellite_imagery_without_a_background_map(sandbox):
    basemap = sandbox.root / "data" / "map" / "offline-maps"
    basemap.mkdir(parents=True)
    fake_pmtiles.write(basemap / "world.sat-overview.pmtiles", 0, 8)
    db = answers(
        **{"key = 'region_name'": "Luxembourg", "key = 'region_id'": "luxembourg"}
    )
    result = sandbox.run(
        "start.sh", FAKE_DB_EXISTS="1", FAKE_DB_ANSWERS=db, FAKE_PORTS_UP="8001 5173"
    )
    assert result.returncode == 0, result.stderr + result.stdout
    assert "Satellite imagery" in result.stdout


def test_start_without_a_desktop(sandbox):
    """No display to open a terminal in: it says how to start the frontend by hand."""
    db = answers(**{"key = 'region_name'": "Luxembourg"})
    result = sandbox.run(
        "start.sh", FAKE_DB_EXISTS="1", FAKE_DB_ANSWERS=db, FAKE_PORTS_UP="8001"
    )
    assert result.returncode == 0, result.stderr + result.stdout
    assert "npm start" in result.stdout
    assert not [
        c
        for c in sandbox.calls()
        if c[0] in ("ptyxis", "gnome-terminal", "konsole", "xterm")
    ]


# --- A real build, export and import, in a separate test database (opt-in) ----------

# Big or local-only things left out of the copy the real build runs from.
NOT_COPIED = shutil.ignore_patterns(
    "data",
    "node_modules",
    "dist",
    ".git",
    ".venv",
    "__pycache__",
    ".env",
    ".env.bak",
    "*.mbtiles",
)
# The running stack's ports would clash: the test project's database gets a free one
# (database_url asks Docker which), the rest none.
OWN_PORTS = """services:
  db:
    ports: !override
      - "127.0.0.1::5432"
  tegola:
    ports: !reset []
  backend:
    ports: !reset []
"""


@pytest.mark.skipif(
    os.environ.get("OIM_TEST_REAL_BUILD") != "1",
    reason="builds Luxembourg for real in a separate Docker project (several minutes); set OIM_TEST_REAL_BUILD=1",
)
def test_real_build_export_and_import(tmp_path):
    """End to end with real Docker, in its own Compose project ("oimtest": its own
    containers and volumes, a database port of its own), so the real map database and the
    running app are left alone. Uses the Luxembourg extract in data/sources/osm/ (downloaded
    if missing). Builds, exports, imports the export back, and removes everything."""
    root = tmp_path / "repo"
    shutil.copytree(REPO, root, ignore=NOT_COPIED)
    sources = root / "data" / "sources"
    exports = root / "data" / "map" / "exports"
    for folder in ("osm", "eez"):
        (sources / folder).mkdir(parents=True)
    for name in (
        "luxembourg-latest.osm.pbf",
        "luxembourg-latest.osm.pbf.md5",
        "geofabrik-index-v1.json",
    ):
        if (REPO_SOURCES / "osm" / name).exists():
            shutil.copy2(REPO_SOURCES / "osm" / name, sources / "osm" / name)
    for eez in (REPO_SOURCES / "eez").glob("EEZ_*.zip"):
        shutil.copy2(eez, sources / "eez" / eez.name)
    (root / "compose.test.yml").write_text(OWN_PORTS)
    env = {
        **os.environ,
        "COMPOSE_PROJECT_NAME": "oimtest",
        "COMPOSE_FILE": "docker-compose.yml:docker-compose.override.yml:compose.test.yml",
    }

    def run(*command: str, timeout: int = 3600) -> subprocess.CompletedProcess:
        result = subprocess.run(
            command,
            cwd=root,
            env=env,
            capture_output=True,
            text=True,
            timeout=timeout,
            stdin=subprocess.DEVNULL,
            check=False,
        )
        assert result.returncode == 0, result.stdout[-4000:] + result.stderr[-4000:]
        return result

    def query(sql: str) -> str:
        return run(
            "docker",
            "compose",
            "exec",
            "-T",
            "db",
            "psql",
            "-U",
            "osm",
            "osm",
            "-tAc",
            sql,
        ).stdout.strip()

    def check_database() -> None:
        assert (
            query("SELECT value FROM oim_build_info WHERE key = 'region_id'")
            == "luxembourg"
        )
        assert int(query("SELECT count(*) FROM osm_power_line")) > 100
        assert int(query("SELECT count(*) FROM grid_edge")) > 10
        assert int(query("SELECT count(*) FROM search_feature")) > 100
        assert int(query("SELECT count(*) FROM site_feature")) > 10

    try:
        run(
            "bash",
            "scripts/build-region.sh",
            "--region",
            "luxembourg",
            "--yes",
            "--no-images",
            "--no-extra",
            "--basemap",
            "none",
        )
        check_database()
        run("bash", "scripts/export-db.sh", "--yes", "--no-docker-images")
        manifest = json.loads((exports / "luxembourg.json").read_text())
        dump = exports / "luxembourg.oimdb"
        assert manifest["sha256"] == hashlib.sha256(dump.read_bytes()).hexdigest()
        run("bash", "scripts/import-db.sh", str(dump), "--yes")
        check_database()
    finally:
        subprocess.run(
            ["docker", "compose", "down", "-v", "--rmi", "local", "--remove-orphans"],
            cwd=root,
            env=env,
            capture_output=True,
            check=False,
            timeout=600,
        )


# --- offline-maps.sh -------------------------------------------------------------------


@pytest.mark.parametrize(
    "args, message",
    [
        (["--yes"], "Unknown option: --yes"),
        (["--everything"], "Unknown option: --everything"),
    ],
)
def test_satellite_refuses_bad_options_before_doing_anything(sandbox, args, message):
    result = sandbox.run("offline-maps.sh", *args)
    assert result.returncode != 0
    assert message in result.stderr + result.stdout
    assert sandbox.calls() == []
    assert not sandbox.wiped()


def test_build_steps_never_end_in_a_failing_test():
    # Under `set -e`, a step whose last line is `[[ ... ]] && ...` (or a bare
    # test) returns "failed" when the test is false, and the build stops there
    # without a word. (It happened with --no-extra.) End steps with `if` instead.
    script = BUILD_SCRIPT
    flow = script[script.rindex("# The build: all the questions first") :]
    steps = re.findall(r"^([a-z_]+)$", flow, re.MULTILINE)
    assert len(steps) > 10
    for step in steps:
        body = re.search(rf"\n{step}\(\) \{{\n(.*?)\n\}}\n", script, re.DOTALL).group(1)
        last = [line.strip() for line in body.split("\n") if line.strip()][-1]
        assert "&&" not in last and not last.startswith("["), f"{step}: {last}"


def test_number_towers(sandbox):
    # The tower numbers' SQL, the numbering (the backend's code, in Docker), then
    # Tegola made again so the map shows them.
    result = sandbox.run("number-towers.sh")
    assert result.returncode == 0, result.stderr + result.stdout
    assert sandbox.docker_calls("psql")  # schema/fork/tower-numbers.sql
    assert sandbox.docker_calls("run", "src.fork.tower_numbers")
    assert sandbox.docker_calls("up", "--force-recreate", "tegola")
    assert "Towers numbered" in result.stdout


def current_hash(function: str) -> str:
    """A fingerprint as the scripts work it out now (lib/db.sh's FUNCTION)."""
    common = Path(__file__).resolve().parents[1] / "lib" / "common.sh"
    result = subprocess.run(
        ["bash", "-c", f'source "{common}"; {function}'],
        capture_output=True,
        text=True,
        check=True,
    )
    return result.stdout.strip()


def test_rebuild_sql_refused_when_the_import_changed(sandbox):
    result = sandbox.run(
        "rebuild-sql.sh",
        FAKE_DB_EXISTS="1",
        FAKE_DB_ANSWERS=answers(import_hash="0123456789ab"),
    )
    assert result.returncode != 0
    assert "build it in full" in result.stderr + result.stdout
    assert not sandbox.docker_calls("run", "src.fork.tower_numbers")


def test_rebuild_sql_runs_the_sql_again_when_the_import_is_the_same(sandbox):
    result = sandbox.run(
        "rebuild-sql.sh",
        FAKE_DB_EXISTS="1",
        FAKE_DB_ANSWERS=answers(import_hash=current_hash("import_hash")),
    )
    assert result.returncode == 0, result.stderr + result.stdout
    assert sandbox.docker_calls("psql")
    assert sandbox.docker_calls("run", "src.fork.tower_numbers")
    assert sandbox.docker_calls("up", "--force-recreate", "tegola")
    assert not sandbox.wiped()


def test_rebuild_sql_of_the_objects_refused_when_the_mapping_changed(sandbox):
    result = sandbox.run(
        "rebuild-sql.sh",
        "--objects",
        FAKE_DB_EXISTS="1",
        FAKE_DB_ANSWERS=answers(
            import_hash="0123456789ab", mapping_hash="0123456789ab"
        ),
    )
    assert result.returncode != 0
    assert "build it in full" in result.stderr + result.stdout


def test_rebuild_sql_of_the_objects_needs_the_regions_extract(sandbox):
    result = sandbox.run(
        "rebuild-sql.sh",
        "--objects",
        FAKE_DB_EXISTS="1",
        FAKE_DB_ANSWERS=answers(
            import_hash="0123456789ab", mapping_hash=current_hash("mapping_hash")
        ),
    )
    assert result.returncode != 0
    assert "extract isn't here" in result.stderr + result.stdout


def test_rebuild_sql_of_the_sites_only(sandbox):
    result = sandbox.run(
        "rebuild-sql.sh",
        "--sites",
        FAKE_DB_EXISTS="1",
        FAKE_DB_ANSWERS=answers(
            import_hash=current_hash("import_hash"),
            schema_hash_without_sites=current_hash("schema_hash_without_sites"),
        ),
    )
    assert result.returncode == 0, result.stderr + result.stdout
    assert "Sorting critical sites" in result.stdout
    assert "Preparing search" in result.stdout
    assert "power grid" not in result.stdout
    assert not sandbox.docker_calls("run", "src.fork.tower_numbers")
    assert sandbox.docker_calls("up", "--force-recreate", "tegola")


def test_rebuild_sql_of_the_sites_refused_when_more_changed(sandbox):
    result = sandbox.run(
        "rebuild-sql.sh",
        "--sites",
        FAKE_DB_EXISTS="1",
        FAKE_DB_ANSWERS=answers(
            import_hash=current_hash("import_hash"),
            schema_hash_without_sites="0123456789ab",
        ),
    )
    assert result.returncode != 0
    assert "run all the steps" in result.stderr + result.stdout
    assert not sandbox.docker_calls("up", "--force-recreate", "tegola")
