"""The app on an external drive: run.sh (what a computer without internet runs) and
prepare-drive.sh (which fills the drive), in test_setup_scripts.py's sandbox: fake
`docker`, everything written in a temporary folder."""

import gzip
import json
import platform
import subprocess
from pathlib import Path

import pytest
from conftest import SCRIPTS
from test_setup_scripts import Sandbox, answers, make_export

REPO = SCRIPTS.parent
RUN = "../run.sh"
PROCESSORS = {"x86_64": "amd64", "aarch64": "arm64"}


@pytest.fixture
def drive(tmp_path) -> Sandbox:
    """The app's folder on a drive, with a map database's export and the images."""
    sandbox = Sandbox(tmp_path)
    (tmp_path / "run.sh").write_text((REPO / "run.sh").read_text())
    exports = make_export(sandbox).parent
    (exports / "docker-images.tar.gz").write_bytes(gzip.compress(b"images"))
    save_images_manifest(exports, PROCESSORS[platform.machine()])
    return sandbox


def save_images_manifest(exports: Path, architecture: str) -> None:
    manifest = {
        "project": "openinframap",
        "architecture": architecture,
        "saved_at": "2026-12-29T00:00:00Z",
        "ids": "",
    }
    (exports / "docker-images.json").write_text(json.dumps(manifest, indent=2))


def exported_checksum(sandbox: Sandbox) -> str:
    manifest = sandbox.root / "data" / "map" / "exports" / "luxembourg.json"
    return json.loads(manifest.read_text())["sha256"]


def files_in(folder: Path) -> set[str]:
    return {str(p.relative_to(folder)) for p in folder.rglob("*") if p.is_file()}


# --- run.sh -----------------------------------------------------------------------


def test_the_first_start_sets_everything_up(drive):
    before = files_in(drive.root / "data")
    result = drive.run(RUN, "--yes")
    assert result.returncode == 0, result.stderr + result.stdout
    assert drive.docker_calls("load")
    assert drive.docker_calls("pg_restore", "--exit-on-error")
    for service in ("tegola", "backend", "gate"):
        assert drive.docker_calls("up", service), service
    # The images come with the drive: nothing built, which would need the internet.
    assert not drive.docker_calls("--build") and not drive.docker_calls("build")
    # The drive is only read: the computer's own things are in the user's folder.
    assert files_in(drive.root / "data") == before
    own = drive.root / "home" / ".local" / "share" / "openinframap"
    assert (own / "docker-images-loaded").exists()


def test_the_next_start_only_starts(drive):
    drive.run(RUN, "--yes")
    drive.log.write_text("")
    here = answers(restored_export=exported_checksum(drive))
    result = drive.run(RUN, FAKE_DB_EXISTS="1", FAKE_DB_ANSWERS=here)
    assert result.returncode == 0, result.stderr + result.stdout
    assert "up to date" in result.stdout
    assert not drive.docker_calls("load")
    assert not drive.docker_calls("pg_restore")
    assert not drive.wiped()
    # One left from before the drive was unplugged looks at the old connection.
    assert drive.docker_calls("up", "--force-recreate", "backend")


def test_an_updated_drive_replaces_the_database_and_keeps_my_layers(drive):
    db = {
        "restored_export": "an older export",
        "to_regclass('userdata.app_user') IS NOT NULL": "t",
        "count(*) FROM userdata.save": "3",
    }
    result = drive.run(RUN, "--yes", FAKE_DB_EXISTS="1", FAKE_DB_ANSWERS=answers(**db))
    assert result.returncode == 0, result.stderr + result.stdout
    assert drive.docker_calls("pg_dump", "userdata")
    assert drive.docker_calls("pg_restore", "userdata")


def test_stop(drive):
    result = drive.run(RUN, "stop")
    assert result.returncode == 0, result.stderr
    assert drive.docker_calls("compose", "stop")
    assert not drive.docker_calls("up")


def test_another_kind_of_processor_is_refused(drive):
    save_images_manifest(drive.root / "data" / "map" / "exports", "riscv64")
    result = drive.run(RUN, "--yes")
    assert result.returncode != 0
    assert "riscv64 processors" in result.stderr
    assert not drive.docker_calls("load")


def test_an_old_compose_gets_the_drives_copy(drive):
    kept = drive.root / "data" / "installers" / "docker" / "linux" / "any-amd64"
    kept.mkdir(parents=True)
    (kept / "docker-compose").write_text("the drive's")
    result = drive.run(RUN, "--yes", FAKE_COMPOSE_VERSION="2.20.0")
    plugin = drive.root / "home" / ".docker" / "cli-plugins" / "docker-compose"
    assert plugin.read_text() == "the drive's"
    # The fake still says 2.20 afterwards: said, rather than going on with it.
    assert result.returncode != 0
    assert "or newer is needed" in result.stderr


# --- prepare-drive.sh -------------------------------------------------------------


@pytest.fixture
def project(drive, tmp_path) -> Sandbox:
    """The project to copy: committed code, one change that isn't, maps, installers."""
    data = drive.root / "data"
    (data / "map" / "offline-maps").mkdir()
    (data / "map" / "offline-maps" / "world.pmtiles").write_text("map")
    (data / "installers").mkdir()
    (data / "installers" / "install-docker.sh").write_text("docker")
    (data / "local").mkdir()
    (data / "local" / "login.txt").write_text("secret")
    (drive.root / ".gitignore").write_text("data/\nhome/\nbin/\ncalls.log\n/drive/\n")
    git(drive.root, "init", "-q")
    git(drive.root, "add", ".")
    git(drive.root, "commit", "-qm", "code")
    (drive.root / "not-committed.txt").write_text("draft")
    (tmp_path / "drive").mkdir()
    return drive


def git(folder: Path, *args: str) -> None:
    who = ["-c", "user.name=Test", "-c", "user.email=test@example.org"]
    subprocess.run(["git", "-C", str(folder), *who, *args], check=True)


def prepare(sandbox: Sandbox) -> subprocess.CompletedProcess:
    # A temporary folder is on the project's own disk: asked about, answered yes.
    return sandbox.run(
        "prepare-drive.sh", str(sandbox.root / "drive"), answers="y\n" * 3
    )


def test_prepare_a_drive_then_update_it(project):
    result = prepare(project)
    assert result.returncode == 0, result.stderr + result.stdout
    on_drive = project.root / "drive"
    app = on_drive / "openinframap"
    assert (on_drive / "START-HERE.txt").exists()
    assert (app / "run.sh").exists()
    assert (app / "data" / "map" / "offline-maps" / "world.pmtiles").exists()
    assert (app / "data" / "map" / "exports" / "docker-images.tar.gz").exists()
    assert (app / "data" / "installers" / "install-docker.sh").exists()
    # This computer's own things and unfinished work stay here.
    assert not (app / "data" / "local").exists()
    assert not (app / "not-committed.txt").exists()

    maps = project.root / "data" / "map" / "offline-maps"
    (maps / "world.pmtiles").unlink()
    (maps / "france.pmtiles").write_text("newer map")
    assert prepare(project).returncode == 0
    assert files_in(app / "data" / "map" / "offline-maps") == {"france.pmtiles"}


def test_somebody_elses_folder_is_left_alone(project):
    theirs = project.root / "drive" / "openinframap" / "photos.zip"
    theirs.parent.mkdir()
    theirs.write_text("mine")
    result = prepare(project)
    assert result.returncode != 0
    assert "isn't this app" in result.stderr
    assert theirs.read_text() == "mine"


def test_a_drive_that_isnt_there(project):
    result = project.run("prepare-drive.sh", "/nowhere", "--yes")
    assert result.returncode != 0
    assert "plugged in" in result.stderr


# --- The wiki files -----------------------------------------------------------------


@pytest.fixture
def wiki(project) -> Path:
    """The wiki files' folder: one the links open in, and one of no use here."""
    folder = project.root / "kiwix"
    folder.mkdir()
    (folder / "wikipedia_en_all_maxi_2024-01.zim").write_text("articles")
    (folder / "gutenberg_en_all_2023-08.zim").write_text("books")
    pages = project.root / "data" / "map" / "wiki" / "pages.json"
    pages.parent.mkdir()
    made_from = {"files": ["wikipedia_en_all_maxi_2024-01.zim"], "items": 1}
    pages.write_text(json.dumps({"folder": str(folder), "made_from": made_from}))
    return folder


def test_the_wiki_goes_on_the_drive_when_said(project, wiki):
    on_drive = project.root / "drive" / "openinframap" / "data" / "wiki"
    result = project.run(
        "prepare-drive.sh", str(project.root / "drive"), answers="y\nn\ny\ny\n"
    )
    assert result.returncode == 0, result.stderr + result.stdout
    assert not on_drive.exists()
    result = prepare(project)
    assert result.returncode == 0, result.stderr + result.stdout
    assert files_in(on_drive) == {"wikipedia_en_all_maxi_2024-01.zim"}
    # A newer file replaces it.
    (wiki / "wikipedia_en_all_maxi_2024-01.zim").rename(
        wiki / "wikipedia_en_all_maxi_2026-01.zim"
    )
    pages = project.root / "data" / "map" / "wiki" / "pages.json"
    pages.write_text(pages.read_text().replace("2024-01", "2026-01"))
    assert prepare(project).returncode == 0
    assert files_in(on_drive) == {"wikipedia_en_all_maxi_2026-01.zim"}


def test_the_drives_wiki_is_started_only_if_its_there(drive):
    drive.run(RUN, "--yes")
    assert not drive.docker_calls("up", "wiki")
    (drive.root / "data" / "wiki").mkdir()
    (drive.root / "data" / "wiki" / "wikipedia_en_all_maxi_2024-01.zim").touch()
    result = drive.run(RUN, "--yes", FAKE_DB_EXISTS="1")
    assert result.returncode == 0, result.stderr
    assert drive.docker_calls("up", "wiki")
