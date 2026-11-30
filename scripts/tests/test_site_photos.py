"""scripts/site_photos.py: aerial photos of sites, to check them by hand."""

import io

from PIL import Image

import site_photos
from site_photos import ImageryFile


def test_a_point_s_pixel_from_the_world_s_top_left():
    assert site_photos.world_pixel(0, 0, 0) == (128.0, 128.0)
    x, y = site_photos.world_pixel(180, 0, 1)
    assert round(x) == 512 and round(y) == 256


def test_a_small_site_is_shown_at_the_closest_zoom_a_large_one_further():
    small = (7.490, 48.540, 7.491, 48.541)
    assert site_photos.frame_of(small).zoom == site_photos.MAX_ZOOM
    large = (7.0, 48.0, 8.0, 49.0)
    assert site_photos.frame_of(large).zoom == site_photos.MIN_ZOOM


def test_the_site_is_in_the_middle_of_its_photo():
    bbox = (7.49, 48.54, 7.50, 48.55)
    frame = site_photos.frame_of(bbox)
    x, y = frame.pixel(7.495, 48.545)
    assert (
        abs(x - site_photos.PHOTO_PIXELS / 2) < 2
        and abs(y - site_photos.PHOTO_PIXELS / 2) < 2
    )


def test_an_area_s_rings_and_a_collection_s_parts_are_its_lines():
    ring = [[0, 0], [1, 0], [1, 1], [0, 0]]
    assert site_photos.shape_lines({"type": "Polygon", "coordinates": [ring]}) == [ring]
    collection = {
        "type": "GeometryCollection",
        "geometries": [{"type": "MultiPolygon", "coordinates": [[ring], [ring]]}],
    }
    assert len(site_photos.shape_lines(collection)) == 2


class FakeReader:
    """A PMTiles reader holding one tile, at (zoom, x, y)."""

    def __init__(self, at: tuple[int, int, int], colour: str):
        self.at = at
        image = Image.new("RGB", (256, 256), colour)
        buffer = io.BytesIO()
        image.save(buffer, "PNG")
        self.data = buffer.getvalue()

    def get(self, zoom: int, x: int, y: int) -> bytes | None:
        return self.data if (zoom, x, y) == self.at else None


WORLD = (-180.0, -85.0, 180.0, 85.0)


def test_the_most_detailed_file_that_has_the_tile_wins():
    coarse = ImageryFile(0, 13, WORLD, FakeReader((13, 4300, 2900), "green"))  # type: ignore[arg-type]
    fine = ImageryFile(12, 17, WORLD, FakeReader((17, 4300 * 16, 2900 * 16), "blue"))  # type: ignore[arg-type]
    tile = site_photos.best_tile([coarse, fine], 17, 4300 * 16, 2900 * 16)
    assert tile is not None and tile.getpixel((0, 0)) == (0, 0, 255)


def test_a_file_without_the_tile_inside_its_rectangle_gives_way_to_the_next():
    # A département's file covers a rectangle, its tiles only inside its outline.
    empty = ImageryFile(12, 17, WORLD, FakeReader((0, 0, 0), "blue"))  # type: ignore[arg-type]
    coarse = ImageryFile(0, 13, WORLD, FakeReader((13, 4300, 2900), "green"))  # type: ignore[arg-type]
    tile = site_photos.best_tile([empty, coarse], 17, 4300 * 16, 2900 * 16)
    assert tile is not None and tile.getpixel((0, 0)) == (0, 128, 0)


def test_a_coarser_tile_s_part_is_cut_out_and_enlarged():
    tile = Image.new("RGB", (256, 256), "black")
    tile.paste((255, 0, 0), (128, 128, 256, 256))
    part = site_photos.enlarged(tile, 3, 3, 1)  # the bottom right quarter
    assert part.size == (256, 256) and part.getpixel((10, 10)) == (255, 0, 0)


def test_the_ids_of_a_csv_its_header_left_out(tmp_path):
    path = tmp_path / "areas.csv"
    path.write_text("osm_id,hectares\n1058969132,69.2\n-13942348,5.7\n")
    assert site_photos.ids_in_csv(path) == [1058969132, -13942348]
