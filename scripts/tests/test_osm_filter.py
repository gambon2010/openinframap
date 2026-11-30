"""scripts/osm_filter.py: the osmium pre-filter keeps what the import mapping needs."""

import subprocess
import sys

from conftest import SCRIPTS


def test_the_filter_keeps_the_infrastructure():
    out = subprocess.run(
        [sys.executable, str(SCRIPTS / "osm_filter.py")],
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    # Upstream's infrastructure (the fork's sites and places: osm_objects.py).
    assert "power=" in out
