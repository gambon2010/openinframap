"""Fork: what a directory search found, as arrays: read from the database in one go
(PostgreSQL's binary COPY: 14 million rows in 5 seconds), sorted by place."""

from __future__ import annotations

import io
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray
from sqlalchemy.ext.asyncio import AsyncConnection
from starlette.concurrency import run_in_threadpool

from .filters import Filters
from .people_query import people_query
from .places import degrees, place_codes
from .query import companies_query

# A row of the COPY: how many values, then each one's length and itself (none is null; a
# person without a place has none's coordinates, NaN).
ROW = np.dtype(
    [
        ("values", ">i2"),
        ("id_length", ">i4"),
        ("id", ">i8"),
        ("lon_length", ">i4"),
        ("lon", ">f4"),
        ("lat_length", ">i4"),
        ("lat", ">f4"),
        ("day_length", ">i4"),
        ("day", ">i4"),
        ("size_length", ">i4"),
        ("size", ">i2"),
        ("departement_length", ">i4"),
        ("departement", ">i2"),
        ("flags_length", ">i4"),
        ("flags", ">i2"),
    ]
)
# What the COPY starts and ends with, around the rows.
COPY_HEADER = 19
COPY_TRAILER = 2
# More than this doesn't fit in memory with the others (every company open is 14 million).
MOST_FOUND = 16_000_000


class TooMany(Exception):
    """More found than can be shown."""


@dataclass(frozen=True)
class Found:
    """What was found, a value each per result, sorted by place."""

    codes: NDArray[np.int64]  # where (places.py)
    ids: NDArray[np.int64]  # its SIRET, a person's number
    days: NDArray[np.uint16]  # opened, born: days since 1900 (0: before, or not known)
    sizes: NDArray[np.uint16]  # its workforce band (query.py), how many companies they run
    departements: NDArray[np.int16]
    flags: NDArray[np.uint8]  # query.py
    unplaced: int = 0  # found too, but nowhere on the map

    def __len__(self) -> int:
        return len(self.ids)

    @property
    def bytes(self) -> int:
        kept = (self.codes, self.ids, self.days, self.sizes, self.departements, self.flags)
        return sum(values.nbytes for values in kept)


async def find(database: AsyncConnection, filters: Filters) -> Found:
    """Runs a search. TooMany if it finds more than MOST_FOUND."""
    sql, values = people_query(filters) if filters.people else companies_query(filters)
    raw = await database.get_raw_connection()
    connection = raw.driver_connection
    assert connection is not None
    copied = io.BytesIO()
    await connection.copy_from_query(f"{sql} LIMIT {MOST_FOUND + 1}", *values, output=copied, format="binary")
    rows = read_rows(copied.getbuffer())
    if len(rows) > MOST_FOUND:
        raise TooMany
    return await run_in_threadpool(sorted_by_place, rows)


def read_rows(copied: memoryview) -> np.ndarray:
    """The COPY's rows, read where they are."""
    count = (len(copied) - COPY_HEADER - COPY_TRAILER) // ROW.itemsize
    return np.frombuffer(copied, dtype=ROW, offset=COPY_HEADER, count=count)


def sorted_by_place(rows: np.ndarray) -> Found:
    """The rows that have a place, sorted by where they are."""
    lon, lat = rows["lon"].astype(np.float64), rows["lat"].astype(np.float64)
    placed = np.flatnonzero(~np.isnan(lon))
    codes = place_codes(lon[placed], lat[placed])
    by_place = np.argsort(codes, kind="stable")
    order = placed[by_place]
    return Found(
        codes=codes[by_place],
        ids=rows["id"][order].astype(np.int64),
        days=np.clip(rows["day"][order], 0, 2**16 - 1).astype(np.uint16),
        sizes=rows["size"][order].astype(np.uint16),
        departements=rows["departement"][order].astype(np.int16),
        flags=rows["flags"][order].astype(np.uint8),
        unplaced=len(rows) - len(placed),
    )


def summary(found: Found, most_departements: int) -> dict:
    """How many on the map and not, the box around them (west, south, east, north), and the
    départements with the most."""
    if not len(found):
        return {"count": 0, "unplaced": found.unplaced, "bounds": None, "departements": []}
    lon, lat = degrees(found.codes)
    codes, counts = np.unique(found.departements[found.departements > 0], return_counts=True)
    most = np.argsort(-counts)[:most_departements]
    return {
        "count": len(found),
        "unplaced": found.unplaced,
        "bounds": [float(lon.min()), float(lat.min()), float(lon.max()), float(lat.max())],
        "departements": [
            {"code": chr(codes[i] // 256) + chr(codes[i] % 256), "count": int(counts[i])} for i in most
        ],
    }
