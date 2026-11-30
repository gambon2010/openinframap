"""scripts/stamps.py: a step's result reused when what it's made from is the same."""

import os

import stamps


def test_the_same_inputs_the_same_stamp(tmp_path):
    data, code = tmp_path / "france-latest.osm.pbf", tmp_path / "step.py"
    data.write_bytes(b"x" * 10)
    code.write_text("print(1)")
    assert stamps.stamp_of([data], [code]) == stamps.stamp_of([data], [code])


def test_a_newer_download_or_other_code_another_stamp(tmp_path):
    data, code = tmp_path / "france-latest.osm.pbf", tmp_path / "step.py"
    data.write_bytes(b"x" * 10)
    code.write_text("print(1)")
    before = stamps.stamp_of([data], [code])
    code.write_text("print(2)")
    assert stamps.stamp_of([data], [code]) != before
    code.write_text("print(1)")
    # The same size, another date: downloaded again.
    os.utime(data, (1, 1))
    assert stamps.stamp_of([data], [code]) != before


def test_reused_only_once_stamped(tmp_path):
    stamp_file = tmp_path / "stamp"
    assert not stamps.is_current(stamp_file, "a")
    stamps.write_stamp(stamp_file, "a")
    assert stamps.is_current(stamp_file, "a") and not stamps.is_current(stamp_file, "b")


def test_a_missing_data_file_said_so(tmp_path):
    assert stamps.stamp_of([tmp_path / "gone.pmtiles"], []) == "gone.pmtiles missing\n"
