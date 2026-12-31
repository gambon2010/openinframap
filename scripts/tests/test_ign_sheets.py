"""scripts/extradata/ign_sheets.py: the sheets' download, kept."""

import pytest

from extradata.ign_sheets import IgnMapSheets

TILE = {"properties": {"numero": "097_028"}}


def test_a_failed_download_leaves_nothing_to_be_taken_for_the_file(
    tmp_path, monkeypatch
):
    sheets = IgnMapSheets()
    monkeypatch.setattr(IgnMapSheets, "FILE", tmp_path / "extra" / "sheets.json.gz")

    def fails():
        raise ConnectionError

    monkeypatch.setattr(sheets, "download", fails)
    with pytest.raises(ConnectionError):
        sheets.tiles()
    monkeypatch.setattr(sheets, "download", lambda: [TILE])
    assert sheets.tiles() == [TILE]
    monkeypatch.setattr(sheets, "download", fails)
    assert sheets.tiles() == [TILE]
