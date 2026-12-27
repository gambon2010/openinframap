"""directory/found.py, places.py, tiles.py, pages.py, kept.py: what a search found,
grouped in tiles without losing any, and paged."""

import asyncio
import math
import struct

import mapbox_vector_tile  # type: ignore[import-untyped]
import numpy as np
import pytest

from src.fork.directory.filters import WrongFilter
from src.fork.directory.found import COPY_HEADER, ROW, Found, read_rows, sorted_by_place, summary
from src.fork.directory.kept import KeptSearches
from src.fork.directory.pages import View, page_of, read_view, safe_cell
from src.fork.directory.places import degrees, place_codes
from src.fork.directory.tiles import PLACES_ZOOM, tile

BAS_RHIN = ord("6") * 256 + ord("7")
PARIS = ord("7") * 256 + ord("5")


COLUMNS = ("id", "lon", "lat", "day", "size", "departement", "flags")
USUAL = (0, 0, 0, 0, 0, BAS_RHIN, 0)


def rows(*results: tuple[float, ...]) -> np.ndarray:
    """Rows as the database's: COLUMNS, those not given the USUAL ones."""
    found = np.zeros(len(results), dtype=ROW)
    for row, result in enumerate(results):
        for column, value in zip(COLUMNS, result + USUAL[len(result) :]):
            found[column][row] = value
    return found


def search(*results) -> Found:
    return sorted_by_place(rows(*results))


def ids_of(found: Found, view: View) -> tuple[int, list[int]]:
    count, which = page_of(found, view)
    return count, found.ids[which].tolist()


def around_strasbourg(count: int) -> Found:
    random = np.random.default_rng(1)
    lon, lat = 7.75 + random.normal(0, 0.5, count), 48.58 + random.normal(0, 0.5, count)
    return search(*zip(range(1, count + 1), lon, lat))


def tile_of(lon: float, lat: float, z: int) -> tuple[int, int, int]:
    down = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2
    return z, int((lon + 180) / 360 * 2**z), int(down * 2**z)


def decoded(data: bytes) -> list[dict]:
    layer = mapbox_vector_tile.decode(data, default_options={"y_coord_down": True})["found"]
    return [
        {**feature["properties"], "at": feature["geometry"]["coordinates"]} for feature in layer["features"]
    ]


def test_the_copy_s_rows_are_read_as_the_database_writes_them():
    values = (12, 7.75, 48.5, 40_000, 3, BAS_RHIN, 2)
    formats = (">q", ">f", ">f", ">i", ">h", ">h", ">h")
    row = struct.pack(">h", 7) + b"".join(
        struct.pack(">i", struct.calcsize(f)) + struct.pack(f, v) for f, v in zip(formats, values)
    )
    read = read_rows(memoryview(b"\0" * COPY_HEADER + row * 2 + struct.pack(">h", -1)))
    assert len(read) == 2
    assert tuple(read[1][name] for name in ("id", "day", "size", "flags")) == (12, 40_000, 3, 2)


def test_a_place_comes_back_from_its_code_within_a_metre():
    lon, lat = np.array([7.75, -4.5, 55.5]), np.array([48.58, 48.4, -21.1])
    back = degrees(place_codes(lon, lat))
    assert np.abs(back[0] - lon).max() < 1e-5
    assert np.abs(back[1] - lat).max() < 1e-5


@pytest.mark.parametrize("z", [0, 5, 9, 12])
def test_a_zoom_s_tiles_hold_every_result_once(z):
    found = around_strasbourg(3000)
    tiles = {tile_of(lon, lat, z) for lon, lat in zip(*degrees(found.codes))}
    encoded = [tile(found, *one) for one in tiles]
    assert sum(point["count"] for data in encoded for point in decoded(data)) == 3000


def test_zoomed_in_every_place_is_on_its_own_with_what_s_there():
    found = search((11, 7.75, 48.58), (12, 7.75, 48.58), (13, 7.751, 48.58, 0, 0, BAS_RHIN, 3))
    points = decoded(tile(found, *tile_of(7.75, 48.58, PLACES_ZOOM)))
    shared = next(point for point in points if point["count"] == 2)
    alone = next(point for point in points if point["count"] == 1)
    assert "id" not in shared
    assert alone == {**alone, "id": "13", "rough": True, "closed": True}
    # The shared place's code asks for the two there.
    assert ids_of(found, View(place=int(shared["place"]))) == (2, [11, 12])


def test_one_result_is_asked_by_its_id():
    found = search((11, 7.75, 48.58), (12, 7.76, 48.59))
    assert ids_of(found, View(only=12)) == (1, [12])
    assert ids_of(found, View(only=13)) == (0, [])


def test_no_tile_where_nothing_was_found():
    assert tile(search((1, 7.75, 48.58)), *tile_of(2.35, 48.85, 10)) is None
    assert tile(search(), 0, 0, 0) is None


def test_someone_without_a_place_is_counted_apart():
    nowhere = float("nan")
    found = search((1, 7.75, 48.58), (2, nowhere, nowhere))
    assert (list(found.ids), found.unplaced) == ([1], 1)
    assert summary(found, 1)["unplaced"] == 1
    assert summary(search((2, nowhere, nowhere)), 1)["count"] == 0


def test_the_summary_counts_and_names_the_departements_with_the_most():
    found = search((1, 7.75, 48.58), (2, 7.8, 48.6), (3, 2.35, 48.85, 0, 0, PARIS), (4, 2.3, 48.8, 0, 0, 0))
    said = summary(found, 1)
    assert said["count"] == 4
    assert said["departements"] == [{"code": "67", "count": 2}]
    assert said["bounds"] == pytest.approx([2.3, 48.58, 7.8, 48.85], abs=1e-4)
    assert summary(search(), 1)["count"] == 0


DATED = [(1, 7.0, 48, 300, 2), (2, 7.1, 48, 100, 5), (3, 7.2, 48, 0, 0), (4, 7.3, 48, 200, 9)]


@pytest.mark.parametrize(
    "sort, order",
    [("near", [1, 2, 3, 4]), ("newest", [1, 4, 2, 3]), ("oldest", [2, 4, 1, 3]), ("largest", [4, 2, 1, 3])],
)
def test_the_list_s_orders_those_not_dated_last(sort, order):
    found = search(*DATED)
    assert ids_of(found, View(sort=sort, centre=(6.9, 48))) == (4, order)
    # The same, a page at a time.
    pages = [ids_of(found, View(sort=sort, centre=(6.9, 48), page=page, size=3))[1] for page in range(3)]
    assert pages == [order[:3], order[3:], []]


def test_the_list_of_what_the_map_shows():
    count, ids = ids_of(search(*DATED), View(bounds=(7.05, 47, 7.25, 49), centre=(6.9, 48)))
    assert (count, ids) == (2, [2, 3])


def test_a_view_is_read_and_a_wrong_one_refused():
    assert read_view({"centre": "7~48", "page": "2", "size": "99999"}) == View(
        centre=(7, 48), page=2, size=2000
    )
    for wrong in ({"sort": "name"}, {"centre": "7"}, {"bounds": "1~2~3"}, {"page": "two"}):
        with pytest.raises(WrongFilter):
            read_view(wrong)


def test_a_cell_a_spreadsheet_would_run_is_text():
    assert safe_cell("=HYPERLINK(1)") == "'=HYPERLINK(1)"
    assert safe_cell(-1.5) == -1.5


def test_the_oldest_search_is_dropped_and_run_again_when_asked():
    async def ask():
        runs: list[str] = []

        def run(key: str):
            async def one() -> Found:
                runs.append(key)
                await asyncio.sleep(0)
                return search((1, 7, 48), (2, 8, 48))

            return one

        kept = KeptSearches(most_bytes=search((1, 7, 48), (2, 8, 48)).bytes * 2)
        # Two asking at once: run once.
        await asyncio.gather(kept.get("a", run("a")), kept.get("a", run("a")))
        await kept.get("b", run("b"))
        await kept.get("a", run("a"))
        await kept.get("c", run("c"))  # drops b, the one asked for longest ago
        await kept.get("a", run("a"))
        await kept.get("b", run("b"))
        return runs

    assert asyncio.run(ask()) == ["a", "b", "c", "b"]
