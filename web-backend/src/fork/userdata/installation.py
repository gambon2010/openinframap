"""Fork: this installation's identity (docs/plans/archive/peer-to-peer-layers.md): a random id,
written with every change made here, its name for the others, and its key pair. A file
outside the database, or an export put back on another computer would be a second
installation with the same id; made again when the database is lost (scripts/lib/db.sh), as
its changes' numbers start over."""

import base64
import json
import os
import tempfile
import uuid
from dataclasses import dataclass, replace
from pathlib import Path

from nacl.public import PrivateKey

from ..paths import INSTALLATION_DIR

IDENTITY_FILE = INSTALLATION_DIR / "identity.json"


@dataclass(frozen=True)
class Identity:
    id: uuid.UUID
    name: str
    # Where the others reach it (https://...); empty: they don't.
    address: str
    key: PrivateKey


def identity() -> Identity:
    """Read each time: the file can be taken away while the backend runs."""
    try:
        return read_identity(IDENTITY_FILE)
    except FileNotFoundError:
        make_identity(IDENTITY_FILE)
        return read_identity(IDENTITY_FILE)


def installation_id() -> uuid.UUID:
    return identity().id


def rename(name: str, address: str) -> None:
    changed = replace(identity(), name=name, address=address)
    with written_whole(IDENTITY_FILE, changed) as written:
        os.link(written.name, f"{written.name}.new")
        os.replace(f"{written.name}.new", IDENTITY_FILE)


def read_identity(file: Path) -> Identity:
    kept = json.loads(file.read_text())
    key = PrivateKey(base64.b64decode(kept["key"]))
    return Identity(uuid.UUID(kept["id"]), kept["name"], kept["address"], key)


def make_identity(file: Path) -> None:
    """The file, whole from its first moment; when two make it at once, the first's stays."""
    file.parent.mkdir(parents=True, exist_ok=True)
    new_id = uuid.uuid4()
    made = Identity(new_id, f"Computer {str(new_id)[:4]}", "", PrivateKey.generate())
    with written_whole(file, made) as written:
        try:
            os.link(written.name, file)
        except FileExistsError:
            pass  # the other one's id is this installation's


def written_whole(file: Path, who: Identity) -> "tempfile._TemporaryFileWrapper[str]":
    """An identity in a file of its own beside `file` (read by its owner only), gone once
    closed: linked to its place, it's there whole."""
    written = tempfile.NamedTemporaryFile("w", dir=file.parent)
    key = base64.b64encode(bytes(who.key)).decode()
    json.dump({"id": str(who.id), "name": who.name, "address": who.address, "key": key}, written)
    written.flush()
    return written
