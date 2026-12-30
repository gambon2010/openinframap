"""The scripts the build runs isolated (python -I, lib/python.sh scripts_python):
each starts, finding its neighbours (data_folders, offline_maps, extradata) itself.
indoor.py and the buildings' names once didn't, and the build carried on without them."""

import subprocess
import sys
from pathlib import Path

import pytest

SCRIPTS = Path(__file__).resolve().parent.parent


@pytest.mark.parametrize(
    "script", ["osm_objects.py", "osm_large_buildings.py", "indoor.py", "extra_data.py"]
)
def test_starts_when_run_isolated(script):
    ran = subprocess.run(
        [sys.executable, "-I", str(SCRIPTS / script), "--help"],
        check=False,  # the return code is what is checked
        capture_output=True,
        text=True,
    )
    assert ran.returncode == 0, ran.stderr
