"""src/fork/satellite_dates: the squares, how clear a pass is, what's kept and deleted, and
the downloads, the catalogue and its images faked."""

import asyncio
import json
from datetime import date

import httpx
import numpy as np
import pytest
import rasterio  # type: ignore[import-untyped]
from rasterio.transform import from_bounds  # type: ignore[import-untyped]

from src.fork.satellite_dates import catalogue, passes as passes_module
from src.fork.satellite_dates.catalogue import Scene, scene_of, scenes_over
from src.fork.satellite_dates.clouds import Look, look_at
from src.fork.satellite_dates.cut import picture_of
from src.fork.satellite_dates.downloads import Downloads
from src.fork.satellite_dates.passes import Passes, averaged
from src.fork.satellite_dates.places import Place, only_of
from src.fork.satellite_dates.squares import SQUARE_PIXELS, Area
from src.fork.satellite_dates.store import Store

STRASBOURG = Area(2136, 1413, 1)
JUNE, JULY, AUGUST = date(2026, 6, 1), date(2026, 7, 1), date(2026, 8, 1)


def scene(day: date = JUNE, share: float = 1.0, name: str = "a") -> Scene:
    return Scene(name, day, 5.0, f"{name}.tif", f"{name}-mask.tif", share)


def test_an_area_is_named_after_its_squares():
    area = Area.named("2136-1408-2")
    assert area == Area(2136, 1408, 2)
    assert area.name == "2136-1408-2"
    assert list(area.squares()) == [(2136, 1408), (2137, 1408), (2136, 1409), (2137, 1409)]


@pytest.mark.parametrize("name", ["", "../1-1", "1-1-5", "4095-1-2", "5000-1-1", "1-1"])
def test_what_isnt_an_area_is_refused(name):
    with pytest.raises(ValueError):
        Area.named(name)


def test_where_an_area_is():
    west, south, east, north = STRASBOURG.degrees
    assert west < 7.75 < east
    assert south < 48.58 < north


@pytest.mark.parametrize(
    ("look", "clearness"),
    [
        (Look(masked=0, white=1, covered=100), "clear"),
        (Look(masked=97, white=66, covered=100), "cloudy"),
        # The mask saw nothing, the picture is all clouds (14 November 2026).
        (Look(masked=0, white=86, covered=100), "partly"),
        # Thin haze taken for clouds, the ground shows (15 October 2026).
        (Look(masked=76, white=1, covered=100), "partly"),
        # The pass has only a corner of the area.
        (Look(masked=0, white=0, covered=20), "cloudy"),
    ],
)
def test_how_clear(look, clearness):
    assert look.clearness == clearness


def test_what_a_look_measures():
    mask = np.array([[9, 4], [0, 4]], dtype=np.uint8)  # cloud, vegetation, nothing
    picture = np.full((3, 2, 2), 60, dtype=np.uint8)
    picture[:, 0, 0] = 255
    picture[:, 1, 0] = 0
    assert look_at(mask, picture) == Look(masked=33, white=33, covered=75)


def test_single_white_pixels_are_averaged_out():
    picture = np.full((3, 4, 4), 100, dtype=np.uint8)
    picture[:, 0, 0] = 200
    assert averaged(picture, 2)[0].tolist() == [[125, 100], [100, 100]]


def item(day: str, west: float, name: str) -> dict:
    ring = [[west, 48], [west + 2, 48], [west + 2, 49], [west, 49], [west, 48]]
    return {
        "id": name,
        "geometry": {"type": "Polygon", "coordinates": [ring]},
        "properties": {"datetime": f"{day}T10:37:36Z", "eo:cloud_cover": 12.5},
        "assets": {"visual": {"href": f"{name}.tif"}, "scl": {"href": f"{name}-mask.tif"}},
    }


def test_a_scene_and_its_share_of_the_area():
    whole, beside = (
        scene_of(item("2026-06-01", 7, "a"), STRASBOURG),
        scene_of(item("2026-06-01", 9, "b"), STRASBOURG),
    )
    assert (whole.day, whole.cloud, whole.share) == (JUNE, 12.5, pytest.approx(1))
    assert beside.share == 0


def test_the_catalogue_is_read_to_its_last_page(monkeypatch):
    pages = {
        None: {"features": [item("2026-07-01", 7, "b")], "links": [{"rel": "next", "body": {"next": 2}}]},
        2: {"features": [item("2026-06-01", 7, "a")], "links": [{"rel": "root"}]},
    }

    def answer(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=pages[json.loads(request.content).get("next")])

    client = httpx.AsyncClient
    transport = httpx.MockTransport(answer)
    monkeypatch.setattr(catalogue.httpx, "AsyncClient", lambda **more: client(transport=transport, **more))
    assert list(asyncio.run(scenes_over(STRASBOURG, JUNE, JULY))) == [JULY, JUNE]


def write_image(path, area: Area, colour: int, empty_columns: int = 0) -> str:
    size = 64
    pixels = np.full((3, size, size), colour, dtype=np.uint8)
    pixels[:, :, :empty_columns] = 0
    on_map = from_bounds(*area.mercator, size, size)
    options = {"driver": "GTiff", "width": size, "height": size, "count": 3, "dtype": "uint8"}
    with rasterio.open(path, "w", crs="EPSG:3857", transform=on_map, nodata=0, **options) as image:
        image.write(pixels)
    return str(path)


def test_a_scene_fills_only_what_the_first_lacks(tmp_path):
    half = write_image(tmp_path / "half.tif", STRASBOURG, 100, empty_columns=32)
    whole = write_image(tmp_path / "whole.tif", STRASBOURG, 200)
    picture = picture_of([half, whole], STRASBOURG, 64)
    assert picture[0, 10, 5] == 200 and picture[0, 10, 60] == 100


def full_picture(area: Area) -> np.ndarray:
    side = area.across * SQUARE_PIXELS
    return np.full((3, side, side), 90, dtype=np.uint8)


def test_what_is_kept_isnt_asked_again(tmp_path):
    store, two = Store(tmp_path), Area(2136, 1413, 2)
    assert store.missing(two, JUNE) == [two]
    store.keep(STRASBOURG, JUNE, full_picture(STRASBOURG))
    assert store.missing(two, JUNE) == [Area(2137, 1413, 1), Area(2136, 1414, 1), Area(2137, 1414, 1)]
    assert store.has(STRASBOURG, JUNE) and not store.has(two, JUNE)
    assert not list(tmp_path.rglob("*.part"))


def test_deleting_leaves_what_another_place_has(tmp_path):
    store = Store(tmp_path)
    small = Place(1, "Port", STRASBOURG, (JUNE, JULY), None)
    large = Place(2, "Strasbourg", Area(2136, 1413, 2), (JUNE,), None)
    store.keep(STRASBOURG, JUNE, full_picture(STRASBOURG))
    store.keep(STRASBOURG, JULY, full_picture(STRASBOURG))
    freed = only_of(small, [small, large])
    assert freed == {((2136, 1413), JULY)}
    assert store.size(freed) > 0
    store.delete(freed)
    assert store.has(STRASBOURG, JUNE) and not store.has(STRASBOURG, JULY)


class FakePasses(Passes):
    def __init__(self, store: Store, failing: dict[date, Exception]) -> None:
        super().__init__(store)
        self.failing = failing
        self.asked: list[date] = []

    async def download(self, area: Area, day: date) -> None:
        self.asked.append(day)
        if day in self.failing:
            raise self.failing[day]


def downloaded(tmp_path, failing: dict[date, Exception]) -> tuple[list[date], Downloads]:
    fake = FakePasses(Store(tmp_path), failing)
    downloads = Downloads(fake)

    async def ask() -> None:
        downloads.ask(Place(1, "Port", STRASBOURG, (), None), [JUNE, AUGUST, JULY])
        assert downloads.running
        await downloads.running

    asyncio.run(ask())
    return fake.asked, downloads


def test_the_latest_days_are_downloaded_first(tmp_path):
    asked, downloads = downloaded(tmp_path, {})
    assert asked == [AUGUST, JULY, JUNE]
    assert (downloads.places[1].done, downloads.places[1].total) == (3, 3)


def test_a_day_without_an_image_is_passed_over(tmp_path):
    asked, downloads = downloaded(tmp_path, {AUGUST: passes_module.NoPass()})
    assert asked == [AUGUST, JULY, JUNE]
    assert (downloads.places[1].done, downloads.places[1].trouble) == (2, "none")


def test_without_the_internet_the_others_arent_tried(tmp_path):
    asked, downloads = downloaded(tmp_path, {AUGUST: httpx.ConnectError("offline")})
    assert asked == [AUGUST]
    assert downloads.places[1].trouble == "offline"


def test_only_whats_missing_is_downloaded(tmp_path, monkeypatch):
    store, two = Store(tmp_path), Area(2136, 1413, 2)
    store.keep(STRASBOURG, JUNE, full_picture(STRASBOURG))
    read: list[Area] = []

    def fake_picture(_files, area: Area, _pixels: int) -> np.ndarray:
        read.append(area)
        return full_picture(area)

    monkeypatch.setattr(passes_module, "picture_of", fake_picture)
    passes = Passes(store)
    passes.scenes[two, JUNE] = [scene()]
    asyncio.run(passes.download(two, JUNE))
    asyncio.run(passes.download(two, JUNE))
    assert len(read) == 3 and STRASBOURG not in read
    assert store.has(two, JUNE)
