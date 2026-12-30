"""This installation's identity (userdata/installation.py)."""

from concurrent.futures import ThreadPoolExecutor

from src.fork.userdata import installation


def test_made_once_and_made_again_when_taken_away(tmp_path, monkeypatch):
    file = tmp_path / "installation" / "identity.json"
    monkeypatch.setattr(installation, "IDENTITY_FILE", file)
    first = installation.installation_id()
    assert installation.installation_id() == first
    assert [path.name for path in file.parent.iterdir()] == ["identity.json"]
    file.unlink()
    assert installation.installation_id() != first


def test_asked_for_by_several_at_once_it_is_one(tmp_path, monkeypatch):
    monkeypatch.setattr(installation, "IDENTITY_FILE", tmp_path / "identity.json")
    with ThreadPoolExecutor(8) as pool:
        found = list(pool.map(lambda _: installation.installation_id(), range(40)))
    assert len(set(found)) == 1
