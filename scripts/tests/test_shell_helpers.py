"""scripts/lib/common.sh helpers, run by bash (no Docker, database or network)."""

import json
import os
import re
import shutil
import subprocess
from pathlib import Path

import fake_pmtiles
from conftest import BUILD_SCRIPT, SCRIPTS

COMMON = SCRIPTS / "lib" / "common.sh"


def bash(script: str, **env: str) -> str:
    setup = "".join(f'{key}="{value}"\n' for key, value in env.items())
    result = subprocess.run(
        ["bash", "-c", f'source "{COMMON}"\n{setup}{script}'],
        capture_output=True,
        text=True,
        check=True,
    )
    return result.stdout.strip()


def test_human_size():
    assert bash("human_size 0") == "0B"
    assert bash("human_size 1536") in ("1.5K", "1.5KB", "1.5KiB")
    assert "G" in bash("human_size 3000000000")


def test_set_env_line(tmp_path):
    env = tmp_path / ".env"
    env.write_text("A=1\nB=2\n")
    bash(
        f'set_env_line "{env}" B 3; set_env_line "{env}" C 4; set_env_line "{env}" A ""'
    )
    assert env.read_text() == "B=3\nC=4\n"


def imagery(folder: Path) -> list[dict]:
    """The map's imagery list, written as start.sh writes it (offline-maps.py imagery)."""
    bash(
        f'scripts_python "$REPO_ROOT/scripts/offline-maps.py" imagery --maps-dir "{folder}" >/dev/null'
    )
    return json.loads((folder / "imagery.json").read_text())


def files_and_zooms(found: list[dict]) -> list[tuple[str, str, int, int]]:
    return [(i["file"], i["format"], i["minzoom"], i["maxzoom"]) for i in found]


def test_the_imagery_list(tmp_path):
    (tmp_path / "world.sat-overview.pmtiles").write_bytes(fake_pmtiles.header(0, 8))
    (tmp_path / "lux.sat-regional.pmtiles").write_bytes(fake_pmtiles.header(9, 13))
    # A region's own Blue Marble (made before the world's): not shown.
    (tmp_path / "lux.sat-overview.pmtiles").write_bytes(fake_pmtiles.header(0, 8))
    found = imagery(tmp_path)
    assert found[0]["credit"].startswith("NASA Blue Marble")
    assert files_and_zooms(found) == [
        ("world.sat-overview", "jpg", 0, 8),
        ("lux.sat-regional", "webp", 9, 13),
    ]
    assert bash("satellite_summary", OFFLINE_MAPS_DIR=str(tmp_path)).startswith(
        "world overview, lux regional ("
    )


def test_export_outdated(tmp_path):
    (tmp_path / "lux.oimdb").write_bytes(b"")
    manifest = {"built_at": "B1", "schema_hash": "S1", "extra_data": ""}
    (tmp_path / "lux.json").write_text(json.dumps(manifest, indent=2))
    # The database as build_info and extra_description would read it.
    fake = """
build_info() { case "$1" in region_id) echo lux ;; built_at) echo "$BUILT" ;;
               schema_hash) echo S1 ;; esac; }
extra_description() { echo "$EXTRA"; }
export_outdated && echo outdated || echo current
"""
    assert bash(fake, EXPORTS_DIR=str(tmp_path), BUILT="B1", EXTRA="") == "current"
    assert bash(fake, EXPORTS_DIR=str(tmp_path), BUILT="B2", EXTRA="") == "outdated"
    assert bash(fake, EXPORTS_DIR=str(tmp_path), BUILT="B1", EXTRA="ORE") == "outdated"
    # No export of the region: nothing to bring up to date.
    (tmp_path / "lux.oimdb").unlink()
    assert bash(fake, EXPORTS_DIR=str(tmp_path), BUILT="B2", EXTRA="") == "current"


def test_the_imagery_list_has_every_area_and_source(tmp_path):
    # Each file as offline-maps.py writes it: its own first and last zoom in its header.
    def pmtiles(name, minzoom, maxzoom, tile_format):
        fake_pmtiles.write(tmp_path / name, minzoom, maxzoom, tile_format=tile_format)

    pmtiles("world.sat-overview.pmtiles", 0, 8, "jpg")
    pmtiles("bayern.sat-regional.pmtiles", 9, 12, "webp")
    pmtiles("world.sat-regional.pmtiles", 9, 10, "webp")
    pmtiles("belgium.sat-detailed-be_flanders.pmtiles", 14, 17, "png")
    pmtiles("alsace.sat-detailed-fr_ign.pmtiles", 14, 15, "jpg")
    pmtiles(
        "notes.sat-detailed-nobody.pmtiles", 14, 15, "jpg"
    )  # no such source: not shown
    found = imagery(tmp_path)
    assert any("Digitaal Vlaanderen" in i["credit"] for i in found)
    assert files_and_zooms(found) == [
        ("world.sat-overview", "jpg", 0, 8),
        ("world.sat-regional", "webp", 9, 10),
        ("bayern.sat-regional", "webp", 9, 12),
        ("alsace.sat-detailed-fr_ign", "jpg", 14, 15),
        ("belgium.sat-detailed-be_flanders", "png", 14, 17),
    ]


def test_departement_files_carry_their_bounds_and_are_summed_up(tmp_path):
    # IGN's photos: one file per département, each with what it covers (header).
    for code, box in (
        ("67", (6.94, 48.12, 8.23, 49.08)),
        ("68", (6.84, 47.42, 7.62, 48.31)),
    ):
        fake_pmtiles.write(
            tmp_path / f"fr-{code}.sat-detailed-fr_ign.pmtiles",
            14,
            17,
            tile_format="webp",
            bounds=box,
        )
    fr67 = next(
        i for i in imagery(tmp_path) if i["file"] == "fr-67.sat-detailed-fr_ign"
    )
    assert fr67["bounds"] == [6.94, 48.12, 8.23, 49.08]
    assert fr67["credit"] == "© IGN (Licence Ouverte)"
    summary = bash("satellite_summary", OFFLINE_MAPS_DIR=str(tmp_path))
    assert summary.startswith("IGN photos of 2 départements (")


def test_every_schema_file_is_built_and_fingerprinted():
    built = bash('echo "${SCHEMA_FILES[@]}"').split()
    skipped = bash('echo "${SCHEMA_NOT_BUILT[@]}"').split()
    schema = SCRIPTS.parent / "schema"
    on_disk = {p.stem for p in [*schema.glob("*.sql"), *schema.glob("fork/*.sql")]}
    assert on_disk == set(built) | set(skipped), "add new schema files to SCHEMA_FILES"
    # Upstream's in schema/, the fork's in schema/fork/: found by name either way.
    assert bash("schema_file grid").endswith("/schema/fork/grid.sql")
    assert bash("schema_file views").endswith("/schema/views.sql")
    # build-region.sh runs them in the listed order (functions.sql and eez.sql run
    # elsewhere: at database creation, and in import_eez), with run_schema.
    sites = bash('echo "${SITE_SCHEMA_FILES[@]}"')
    depots = bash('echo "${DEPOT_SCHEMA_FILES[@]}"')
    script = BUILD_SCRIPT.replace('"${SITE_SCHEMA_FILES[@]}"', sites)
    script = script.replace('"${DEPOT_SCHEMA_FILES[@]}"', depots)
    official = bash('echo "${OFFICIAL_SCHEMA_FILES[@]}"')
    script = script.replace('"${OFFICIAL_SCHEMA_FILES[@]}"', official)
    ran = [
        name
        for line in re.findall(r"^\s*run_schema ([a-z0-9 -]+)$", script, re.MULTILINE)
        for name in line.split()
    ]
    assert ran == [name for name in built if name not in ("functions", "eez")]
    labels = bash('echo "${!SCHEMA_LABELS[@]}"').split()
    assert set(ran) <= set(labels), "give each schema step a label in SCHEMA_LABELS"
    # Changing any of them changes the fingerprint.
    before = bash("schema_hash")
    assert len(before) == 12
    assert "local-stats" in built and "grid" in built and "search" in built


def test_run_with_timer_keep_going_returns_the_status():
    out = bash(
        'run_with_timer --keep-going "Step" bash -c "echo why; exit 75" 2>&1 || echo "status $?"'
    )
    assert "why" in out and out.endswith("status 75")
    # Without it, a failure stops the script.
    failed = subprocess.run(
        ["bash", "-c", f'source "{COMMON}"\nrun_with_timer "Step" false; echo after'],
        check=False,
        capture_output=True,
        text=True,
    )
    assert failed.returncode == 1 and "after" not in failed.stdout


def test_latest_line_shows_a_counter_rewriting_its_line(tmp_path):
    log = tmp_path / "log"
    log.write_text("  first\n  1,000/9,000 tiles\r  2,000/9,000 tiles\r\n\n")
    assert bash(f'latest_line "{log}"') == "2,000/9,000 tiles"


# --- Downloading safely (lib/net.sh) ----------------------------------------------

NET = "NET_WAIT_SECONDS=2; NET_CHECK_EVERY=1; sleep() { :; }; "


def test_safely_retries_while_the_server_answers():
    out = bash(
        NET
        + "reachable() { return 0; }; n=0; "
        + "flaky() { n=$((n + 1)); [[ $n -ge 3 ]]; }; "
        + 'safely https://example.org/x flaky 2>/dev/null; echo "status $? after $n"'
    )
    assert out.endswith("status 0 after 3")


def test_safely_gives_up_on_a_failing_download_when_the_server_answers():
    out = bash(
        NET
        + "reachable() { return 0; }; n=0; broken() { n=$((n + 1)); return 22; }; "
        + 'safely https://example.org/x broken 2>/dev/null; echo "status $? after $n"'
    )
    assert out.endswith("status 22 after 3")


def test_safely_waits_for_the_connection_then_goes_on():
    out = bash(
        NET
        + "checks=0; reachable() { checks=$((checks + 1)); [[ $checks -ge 2 ]]; }; "
        + "n=0; flaky() { n=$((n + 1)); [[ $n -ge 2 ]]; }; "
        + 'safely https://example.org/x flaky 2>/dev/null; echo "status $? after $n"'
    )
    assert out.endswith("status 0 after 2")


def test_safely_stops_when_the_connection_stays_down():
    out = bash(
        NET
        + "reachable() { return 1; }; n=0; down() { n=$((n + 1)); return 6; }; "
        + 'safely https://example.org/x down 2>/dev/null; echo "status $? after $n"'
    )
    assert out.endswith("status 75 after 1")


def test_safely_stops_at_once_when_only_the_server_stopped_answering():
    # The internet works (a probe answers), the server doesn't: 76, not 15 min.
    out = bash(
        "NET_WAIT_SECONDS=100000; NET_CHECK_EVERY=1; NET_SERVER_GRACE=2; sleep() { :; }; "
        + 'reachable() { [[ "$1" == https://www.google.com ]]; }; '
        + "n=0; down() { n=$((n + 1)); return 28; }; "
        + 'safely https://tiles.example.org/x down 2>/dev/null; echo "status $? after $n"'
    )
    assert out.endswith("status 76 after 1")


def test_a_download_that_hangs_is_stopped():
    out = bash(
        'run_with_timer --keep-going --stall 2 "Step" sleep 30 2>&1; echo "status $?"'
    )
    assert "No progress for 2s" in out and out.endswith("status 124")


def test_url_parts():
    assert (
        bash("url_origin https://example.org:8080/a/b?c") == "https://example.org:8080"
    )
    assert bash("url_host https://example.org/a") == "example.org"


# --- Other helpers ------------------------------------------------------------------


def test_choose_number_asks_again_until_valid():
    out = subprocess.run(
        ["bash", "-c", f'source "{COMMON}"\nchoose_number 3'],
        input="x\n5\n2\n",
        capture_output=True,
        text=True,
        check=True,
    )
    assert out.stdout.strip() == "2"
    # Enter or no input: the default; --or-enter without one: nothing, status 1.
    assert bash("choose_number 3 2 </dev/null") == "2"
    assert bash("choose_number --or-enter 3 <<<'' || echo back") == "back"


def test_duration():
    assert bash("duration 5") == "5s"
    assert bash("duration 125") == "2m 5s"
    assert bash("duration 3725") == "1h 2m 5s"


def test_json_write_and_get(tmp_path):
    f = tmp_path / "m.json"
    bash(f'json_write "{f}" name="Île-de-France" size:=12 empty=')
    assert json.loads(f.read_text()) == {
        "name": "Île-de-France",
        "size": 12,
        "empty": "",
    }
    assert bash(f'json_get "{f}" name') == "Île-de-France"
    assert bash(f'json_get "{f}" size') == "12"
    assert bash(f'json_get "{f}" empty') == ""
    assert bash(f'json_get "{f}" missing') == ""


def test_json_get_reads_what_python_escapes(tmp_path):
    f = tmp_path / "m.json"
    fields = {"a": 'Géorisques: "ICPE", 100% \\ sites', "last": "b, c"}
    f.write_text(json.dumps(fields, indent=2))
    assert bash(f'json_get "{f}" a') == fields["a"]
    assert bash(f'json_get "{f}" last') == fields["last"]


def test_room_for(tmp_path):
    assert bash(f'room_for 1 "{tmp_path}" here >/dev/null && echo fits') == "fits"
    # Too big: asks (--yes keeps the "no" default).
    assert (
        bash(
            f'ASSUME_YES=1; room_for 999999999999999 "{tmp_path}" here >/dev/null || echo no'
        )
        == "no"
    )


def test_distances_in_the_build_sql_are_real_metres():
    # Map units stretch with latitude (schema/fork/distances.sql): a distance written as
    # a bare number means something else in Norway than in France.
    raw = re.compile(
        r"ST_(DWithin|Buffer|Expand)\([^()]*(\([^()]*\)[^()]*)*,\s*[0-9.]+\s*\)"
    )
    found = []
    for sql in sorted((SCRIPTS.parent / "schema" / "fork").glob("*.sql")):
        found += [f"{sql.name}: {m.group(0)}" for m in raw.finditer(sql.read_text())]
    assert found == [], "use oim_units / oim_max_stretch (schema/fork/distances.sql)"


def test_sentinel_shown_from_its_first_zoom_whatever_its_file_holds(tmp_path):
    (tmp_path / "france.sat-regional.pmtiles").write_bytes(fake_pmtiles.header(5, 13))
    assert files_and_zooms(imagery(tmp_path)) == [
        ("france.sat-regional", "webp", 7, 13)
    ]


def test_the_build_asks_with_the_offline_maps_menu_and_downloads_after(tmp_path):
    # Every question first (the menu, queuing), the downloads after the build.
    calls = tmp_path / "calls"
    out = bash(
        f"""
scripts_python() {{
    if [[ "$*" == *offline-maps.py\\ maps* ]]; then
        echo "maps $*" >> "{calls}"
        [[ "$*" == *--queue-only* ]] && echo '[]' > "$OFFLINE_MAPS_DIR/queue.json"
    fi
}}
docker() {{ :; }}
select_satellite() {{ echo "select" >> "{calls}"; }}
ASSUME_YES=0
choose_offline_maps france 2>&1
echo "--- the build ---" >> "{calls}"
download_offline_maps 2>&1
""",
        OFFLINE_MAPS_DIR=str(tmp_path),
        GEOFABRIK_INDEX="index.json",
    )
    made = calls.read_text().splitlines()
    assert "--queue-only" in made[0] and "--region france" in made[0]
    assert made[1] == "--- the build ---"
    assert "--queued --yes" in made[2]
    assert made[3] == "select"
    assert "Offline maps" in out


def test_the_background_maps_there_are(tmp_path):
    # Served together by the backend, the frontend's default: nothing to set.
    assert "background is empty" in bash(
        "select_basemap 2>&1", OFFLINE_MAPS_DIR=str(tmp_path)
    )
    (tmp_path / "france.pmtiles").write_bytes(b"x")
    (tmp_path / "luxembourg.pmtiles").write_bytes(b"x")
    (tmp_path / "france.sat-regional.pmtiles").write_bytes(b"x")  # imagery: not one
    out = bash("select_basemap 2>&1", OFFLINE_MAPS_DIR=str(tmp_path))
    assert "Offline background map: france, luxembourg" in out
    assert (
        bash("background_areas", OFFLINE_MAPS_DIR=str(tmp_path)) == "france\nluxembourg"
    )


def test_a_build_without_questions_queues_the_maps_asked_for(tmp_path):
    # build-region.sh --maps "sentinel2 fr_ign": each queued for the region, no menu.
    calls = tmp_path / "calls"
    bash(
        f"""
scripts_python() {{ echo "$*" >> "{calls}"; }}
ASSUME_YES=1 MAPS_SOURCES="sentinel2 fr_ign"
choose_offline_maps france
echo "menu flag: $SATELLITE_MENU" >> "{calls}"
ASSUME_YES=1 MAPS_SOURCES="" SATELLITE_MENU=0
choose_offline_maps france
echo "menu flag: $SATELLITE_MENU" >> "{calls}"
""",
        OFFLINE_MAPS_DIR=str(tmp_path),
        GEOFABRIK_INDEX="index.json",
    )
    first, second, flag, none = calls.read_text().splitlines()
    assert "--queue-only" in first and "--yes --source sentinel2 --area france" in first
    assert "--source fr_ign" in second and flag == "menu flag: 1"
    assert none == "menu flag: 0"  # --yes alone: nothing asked, nothing queued


def test_a_stamp_of_data_by_size_and_date_code_by_contents(tmp_path):
    data, code = tmp_path / "france-latest.osm.pbf", tmp_path / "indoor.sql"
    data.write_bytes(b"x" * 10)
    code.write_text("-- one")
    stamp = f'stamp_of "{data}" "{tmp_path}/none.pmtiles" -- "{code}"'
    first = bash(stamp)
    assert "france-latest.osm.pbf 10 " in first and "none.pmtiles missing" in first
    code.write_text("-- two")
    assert bash(stamp) != first


def test_reused_only_once_stamped_with_the_same(tmp_path):
    stamp_file = tmp_path / "x.stamp"
    check = f'is_current "{stamp_file}" "a" && echo same || echo other'
    assert bash(check) == "other"
    bash(f'write_stamp "{stamp_file}" "a"')
    assert bash(check) == "same"
    assert bash(f'is_current "{stamp_file}" "b" && echo same || echo other') == "other"


def test_the_build_makes_its_background_map_itself_not_the_whole_queue():
    # The queue may hold days of satellite imagery queued before: not the build's.
    steps = SCRIPTS / "build" / "steps.sh"
    out = bash(
        f'source "{steps}"; scripts_python() {{ echo "$*"; }}; warn() {{ :; }}; section() {{ :; }}\n'
        "BASEMAP_WORLD=0 BASEMAP_AREA=france make_background_maps"
    )
    assert "--source protomaps" in out and "--area france" in out
    assert "--queued" not in out


def test_the_build_starts_the_chosen_maps_apart_and_doesnt_wait(tmp_path):
    maps, logs = tmp_path / "offline-maps", tmp_path / "logs"
    maps.mkdir()
    (maps / "queue.json").write_text("[]")
    out = bash(
        f'OFFLINE_MAPS_DIR="{maps}" LOGS_DIR="{logs}" SATELLITE_MENU=1 start_maps_queue'
    )
    assert "in the background" in out and str(logs) in out
    # Nothing chosen in the menu: nothing started.
    assert (
        bash(
            f'OFFLINE_MAPS_DIR="{maps}" LOGS_DIR="{logs}" SATELLITE_MENU=0 start_maps_queue'
        )
        == ""
    )


def test_remote_size_is_0_when_the_server_doesn_t_answer_in_time(tmp_path):
    # A slow Geofabrik once stopped a France build that needed nothing from it: the
    # timeout failed the pipe (pipefail) and the assignment ended the script (set -e).
    timing_out = tmp_path / "curl"
    timing_out.write_text("#!/usr/bin/env bash\nexit 28\n")
    timing_out.chmod(0o755)
    size = bash(
        'set -euo pipefail; PATH="$FAKE_BIN:$PATH"; size=$(remote_size https://example.org/x); echo "$size"',
        FAKE_BIN=str(tmp_path),
    )
    assert size == "0"


def test_a_database_wiped_without_its_layers_is_another_installation(tmp_path):
    """Its changes' numbers start over (the backend's userdata/installation.py)."""
    identity = tmp_path / "identity.json"
    wipe = (
        "docker() { :; }; start_db() { :; }; db_volume_exists() { return 0; }; "
        "extra_feature_count() { echo 0; }; save_user_data() { :; }; "
        "user_data_count() { echo $MINE; }; fresh_database >/dev/null"
    )
    for mine, kept in [("3", True), ("0", False)]:
        identity.write_text("{}")
        bash(wipe, INSTALLATION_DIR=str(tmp_path), MINE=mine)
        assert identity.exists() == kept


def test_a_database_that_doesnt_answer_isnt_wiped(tmp_path):
    """What it holds isn't known: that isn't "nothing to keep"."""
    wiped = tmp_path / "wiped"
    bash(
        f'docker() {{ [[ "$*" != *" down "* ]] || touch "{wiped}"; }}; start_db() {{ :; }}; '
        "db_volume_exists() { return 0; }; db_query() { return 1; }; "
        "(fresh_database) >/dev/null 2>&1 || true",
        INSTALLATION_DIR=str(tmp_path),
    )
    assert not wiped.exists()


def test_accounts_alone_are_worth_keeping():
    count = (
        'db_query() { if [[ "$1" == *to_regclass* ]]; then echo t; else echo 2; fi; }; '
        "user_data_count"
    )
    assert bash(count) == "2"


def test_an_older_installations_downloads_are_sorted(tmp_path):
    old = {
        "osm/france-latest.osm.pbf": "sources/osm/france-latest.osm.pbf",
        "osm/france-filtered.osm.pbf": "cache/osm/france-filtered.osm.pbf",
        "osm/france-filtered.osm.pbf.stamp": "cache/osm/france-filtered.osm.pbf.stamp",
        "osm/france-latest.objects/stamp": "cache/osm/france-latest.objects/stamp",
        "osm/build-history.log": "local/logs/build-history.log",
        "basemap/france.stamp": "cache/basemap/france.stamp",
        "basemap/qrank.csv.gz": "sources/basemap/qrank.csv.gz",
        "EEZ_x.zip": "sources/eez/EEZ_x.zip",
        "extra/fr-sirene/a.zip": "sources/extra/fr-sirene/a.zip",
    }
    for name in old:
        path = tmp_path / "data" / "downloads" / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(name)
    sort_downloads(tmp_path)
    for name, new in old.items():
        assert (tmp_path / "data" / new).read_text() == name
    assert not (tmp_path / "data" / "downloads").exists()
    assert "Don't delete" in (tmp_path / "data" / "sources" / "README.txt").read_text()
    assert "any time" in (tmp_path / "data" / "cache" / "README.txt").read_text()


def test_sorting_replaces_nothing(tmp_path):
    for folder, text in (("downloads/extra", "old"), ("sources/extra", "new")):
        path = tmp_path / "data" / folder / "a.zip"
        path.parent.mkdir(parents=True)
        path.write_text(text)
    assert "Some files stay" in sort_downloads(tmp_path)
    assert (tmp_path / "data/sources/extra/a.zip").read_text() == "new"
    assert (tmp_path / "data/downloads/extra/a.zip").read_text() == "old"


def sort_downloads(root: Path) -> str:
    """prepare_data_folders in a copy of the scripts of its own: its data/ is there."""
    shutil.copytree(SCRIPTS / "lib", root / "scripts" / "lib")
    result = subprocess.run(
        ["bash", "-ec", f'source "{root}/scripts/lib/common.sh"; prepare_data_folders'],
        capture_output=True,
        text=True,
        check=True,
        env={key: value for key, value in os.environ.items() if key != "OIM_LOCAL_DIR"},
    )
    return result.stdout + result.stderr


def database_url(tmp_path: Path, port: str) -> subprocess.CompletedProcess:
    fakes = Path(__file__).parent / "fakes"
    return subprocess.run(
        ["bash", "-c", f'source "{COMMON}"; database_url'],
        capture_output=True,
        text=True,
        check=False,
        env={
            **os.environ,
            "PATH": f"{fakes}:{os.environ['PATH']}",
            "FAKE_LOG": str(tmp_path / "log"),
            "FAKE_DB_PORT": port,
        },
    )


def test_the_database_is_the_projects_own(tmp_path):
    # A fixed port once loaded the test build's Luxembourg into the real database.
    found = database_url(tmp_path, "127.0.0.1:49153")
    assert found.stdout.strip() == "postgresql://osm:osm@127.0.0.1:49153/osm"


def test_no_database_port_stops_rather_than_guessing(tmp_path):
    for port in ("", ":0"):
        found = database_url(tmp_path, port)
        assert found.returncode != 0 and "postgresql:" not in found.stdout


def test_no_script_loads_through_a_fixed_port():
    for script in (*SCRIPTS.glob("lib/*.sh"), *SCRIPTS.glob("build/*.sh")):
        assert "localhost:5432" not in script.read_text(), script.name
