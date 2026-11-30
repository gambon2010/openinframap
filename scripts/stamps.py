"""Fork: a build step's result reused when what it's made from is the same: a stamp
of its inputs (the data files' size and date, the code files' contents) written
beside the result once it's whole, compared the next time (build/steps.sh's osmium
filter does the same in shell)."""

import hashlib
from pathlib import Path


def stamp_of(data: list[Path], code: list[Path]) -> str:
    """The inputs' identity: each data file's size and date (gigabytes: not read), each
    code file's contents. A data file missing is said so (as lib/stamps.sh does)."""
    parts = []
    for path in data:
        if not path.exists():
            parts.append(f"{path.name} missing")
            continue
        info = path.stat()
        parts.append(f"{path.name} {info.st_size} {int(info.st_mtime)}")
    for path in code:
        parts.append(f"{path.name} {hashlib.md5(path.read_bytes()).hexdigest()}")
    return "\n".join(parts) + "\n"


def is_current(stamp_file: Path, stamp: str) -> bool:
    """Whether the result beside `stamp_file` was made from these inputs."""
    try:
        return stamp_file.read_text() == stamp
    except FileNotFoundError:
        # Never made, or made only in part (the stamp is written last).
        return False


def write_stamp(stamp_file: Path, stamp: str) -> None:
    """Written once the result is whole."""
    stamp_file.write_text(stamp)
