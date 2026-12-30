"""Fork: this installation's identity (docs/plans/peer-to-peer-layers.md): a random id,
written with every change made here. A file outside the database, or an export put back on
another computer would be a second installation with the same id; made again when the
database is lost (scripts/lib/db.sh), as its changes' numbers start over."""

import json
import os
import tempfile
import uuid
from pathlib import Path

from ..paths import INSTALLATION_DIR

IDENTITY_FILE = INSTALLATION_DIR / "identity.json"


def installation_id() -> uuid.UUID:
    """Read each time: the file can be taken away while the backend runs."""
    try:
        return read_id(IDENTITY_FILE)
    except FileNotFoundError:
        make_identity(IDENTITY_FILE)
        return read_id(IDENTITY_FILE)


def read_id(file: Path) -> uuid.UUID:
    return uuid.UUID(json.loads(file.read_text())["id"])


def make_identity(file: Path) -> None:
    """The file, whole from its first moment; when two make it at once, the first's stays."""
    file.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", dir=file.parent) as written:
        json.dump({"id": str(uuid.uuid4())}, written)
        written.flush()
        try:
            os.link(written.name, file)
        except FileExistsError:
            pass  # the other one's id is this installation's
