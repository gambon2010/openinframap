"""Fork: what a directory search found, as arrays: read from the database in one go
(PostgreSQL's binary COPY: 14 million rows in 5 seconds), sorted by place."""

from __future__ import annotations

import io
from dataclasses import dataclass, fields

import numpy as np
import shapely
from numpy.typing import NDArray
from sqlalchemy.ext.asyncio import AsyncConnection
from starlette.concurrency import run_in_threadpool

from .filters import Filters
from .places import degrees, kilometres, place_codes
from .query import companies_query

# A result's flags (query.py).
ROUGH = 1
CLOSED = 2

# A row of the COPY: how many values, then each one's length and itself (none is null).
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
    ids: NDArray[np.int64]  # its SIRET
    days: NDArray[np.uint16]  # opened: days since 1900 (0: before, or not known)
    sizes: NDArray[np.uint8]  # its workforce band (query.py)
    departements: NDArray[np.int16]
    flags: NDArray[np.uint8]

    def __len__(self) -> int:
        return len(self.ids)

    @property
    def bytes(self) -> int:
        return sum(getattr(self, field.name).nbytes for field in fields(self))


async def find(database: AsyncConnection, filters: Filters) -> Found:
    """Runs a search. TooMany if it finds more than MOST_FOUND."""
    sql, values = companies_query(filters)
    raw = await database.get_raw_connection()
    connection = raw.driver_connection
    assert connection is not None
    copied = io.BytesIO()
    await connection.copy_from_query(f"{sql} LIMIT {MOST_FOUND + 1}", *values, output=copied, format="binary")
    rows = read_rows(copied.getbuffer())
    if len(rows) > MOST_FOUND:
        raise TooMany
    return await run_in_threadpool(sorted_by_place, rows, filters)


def read_rows(copied: memoryview) -> np.ndarray:
    """The COPY's rows, read where they are."""
    count = (len(copied) - COPY_HEADER - COPY_TRAILER) // ROW.itemsize
    return np.frombuffer(copied, dtype=ROW, offset=COPY_HEADER, count=count)


def sorted_by_place(rows: np.ndarray, filters: Filters) -> Found:
    """The rows in the places asked for, sorted by where they are."""
    lon, lat = rows["lon"].astype(np.float64), rows["lat"].astype(np.float64)
    codes = place_codes(lon, lat)
    wanted = in_places_asked(lon, lat, filters)
    order = np.argsort(codes, kind="stable") if wanted is None else wanted[np.argsort(codes[wanted])]
    return Found(
        codes=codes[order],
        ids=rows["id"][order].astype(np.int64),
        days=np.clip(rows["day"][order], 0, 2**16 - 1).astype(np.uint16),
        sizes=rows["size"][order].astype(np.uint8),
        departements=rows["departement"][order].astype(np.int16),
        flags=rows["flags"][order].astype(np.uint8),
    )


def in_places_asked(
    lon: NDArray[np.float64], lat: NDArray[np.float64], filters: Filters
) -> NDArray[np.intp] | None:
    """Which are really near, or inside what's drawn (the database only looked in the box
    around); None: nothing of the kind asked."""
    if not filters.near and not filters.inside:
        return None
    inside = np.ones(len(lon), dtype=bool)
    if filters.near:
        near = filters.near
        inside &= kilometres(lon, lat, near.lon, near.lat) <= near.km
    if filters.inside:
        inside &= shapely.contains_xy(shapely.make_valid(shapely.Polygon(filters.inside)), lon, lat)
    return np.flatnonzero(inside)


def summary(found: Found, most_departements: int) -> dict:
    """How many, the box around them (west, south, east, north), and the départements
    with the most."""
    if not len(found):
        return {"count": 0, "bounds": None, "departements": []}
    lon, lat = degrees(found.codes)
    codes, counts = np.unique(found.departements[found.departements > 0], return_counts=True)
    most = np.argsort(-counts)[:most_departements]
    return {
        "count": len(found),
        "bounds": [float(lon.min()), float(lat.min()), float(lon.max()), float(lat.max())],
        "departements": [
            {"code": chr(codes[i] // 256) + chr(codes[i] % 256), "count": int(counts[i])} for i in most
        ],
    }
