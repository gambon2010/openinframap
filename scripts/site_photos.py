#!/usr/bin/env python3
"""
Fork: aerial photos of critical sites, to check by hand what a site is (the military
areas nothing classifies: data/local/checks/military-areas.csv). Each site's outline
in red, the military, emergency and government sites around it in yellow, over the
most detailed offline imagery that covers it (IGN's aerial photos, else Sentinel-2:
the imagery list, offline_maps/inventory.py); one PNG each in data/local/checks/photos/,
and contact sheets of sixteen, numbered, to look at many at once.

    uv run --project scripts scripts/site_photos.py OSM_ID... [--sheet NAME]
    uv run --project scripts scripts/site_photos.py --csv FILE [--sheet NAME]

OSM ids as site_feature keys them (imposm's: a relation's negative); a CSV's first
column holds them (its header row skipped). Needs the database built.
"""

from __future__ import annotations

import argparse
import csv
import io
import json
from dataclasses import dataclass
from pathlib import Path

import mercantile  # type: ignore[import-untyped]
import psycopg2
from PIL import Image, ImageDraw
from pmtiles.reader import MmapSource, Reader

from data_folders import CHECKS_DIR, OFFLINE_MAPS_DIR
from database import DEFAULT_URL
from offline_maps.inventory import imagery_list

PHOTOS_DIR = CHECKS_DIR / "photos"
PHOTO_PIXELS = 600
# The share of a photo's width the site's outline takes at most: the ground around it
# shows (what it touches tells as much as what's inside).
OUTLINE_SHARE = 0.45
# The closest a photo is taken (IGN's photos stop at 17), the furthest (Sentinel-2's
# 10 m pixels say little closer than this anyway).
MAX_ZOOM, MIN_ZOOM = 17, 10
# How far around a site (real metres) the others are drawn.
NEARBY_METRES = 1500
NEARBY_CATEGORIES = ("military", "military_disused", "emergency", "government")
SITE_COLOUR, NEARBY_COLOUR = "red", "yellow"
TILE_PIXELS = 256
SHEET_COLUMNS, SHEET_CELL = 4, 400


def main() -> None:
    args = parse_args()
    ids = args.osm_ids + (ids_in_csv(args.csv) if args.csv else [])
    connection = psycopg2.connect(args.db_url)
    files = imagery_files()
    PHOTOS_DIR.mkdir(parents=True, exist_ok=True)
    made = []
    for osm_id in ids:
        site = site_shapes(connection, osm_id)
        if site is None:
            print(f"{osm_id}: no such site in site_feature")
            continue
        path = PHOTOS_DIR / f"{osm_id}.png"
        photo(files, site).save(path)
        made.append(path)
        print(path)
    for sheet in contact_sheets(made, args.sheet):
        print(sheet)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("osm_ids", nargs="*", type=int, help="sites' OSM ids")
    parser.add_argument("--csv", type=Path, help="a list of sites (OSM id first)")
    parser.add_argument("--sheet", default="sheet", help="the contact sheets' name")
    parser.add_argument("--db-url", default=DEFAULT_URL)
    return parser.parse_args()


def ids_in_csv(path: Path) -> list[int]:
    """The OSM ids in a CSV's first column, its header row left out."""
    with path.open(newline="", encoding="utf-8") as f:
        rows = list(csv.reader(f))
    return [int(row[0]) for row in rows[1:] if row and row[0].lstrip("-").isdigit()]


# --- The site ----------------------------------------------------------------


@dataclass(frozen=True)
class Site:
    outline: dict  # GeoJSON, degrees
    bbox: tuple[float, float, float, float]  # west, south, east, north
    nearby: list[dict]  # the sites around it (GeoJSON)


SITE = """
    SELECT ST_AsGeoJSON(ST_Transform(geometry, 4326)),
           ST_XMin(b), ST_YMin(b), ST_XMax(b), ST_YMax(b)
      FROM (SELECT geometry, ST_Transform(ST_Envelope(geometry), 4326) AS b
              FROM site_feature WHERE osm_id = %s LIMIT 1) s
"""
NEARBY = """
    SELECT ST_AsGeoJSON(ST_Transform(n.geometry, 4326))
      FROM site_feature s JOIN site_feature n
        ON n.id <> s.id AND n.category IN %s
       AND ST_DWithin(n.geometry, s.geometry, %s * oim_max_stretch())
       AND ST_DWithin(n.geometry, s.geometry, oim_units(%s, s.geometry))
     WHERE s.osm_id = %s
"""


def site_shapes(connection, osm_id: int) -> Site | None:
    """A site's outline, its extent and the sites around it; None if there's none."""
    with connection.cursor() as cur:
        cur.execute(SITE, (osm_id,))
        row = cur.fetchone()
        if row is None:
            return None
        cur.execute(NEARBY, (NEARBY_CATEGORIES, NEARBY_METRES, NEARBY_METRES, osm_id))
        nearby = [json.loads(found) for (found,) in cur.fetchall()]
    outline, *bbox = row
    west, south, east, north = bbox
    return Site(json.loads(outline), (west, south, east, north), nearby)


# --- The photo ---------------------------------------------------------------


@dataclass(frozen=True)
class Frame:
    """Where a photo is: its zoom and its top left corner (world pixels at that zoom)."""

    zoom: int
    left: float
    top: float

    def pixel(self, lon: float, lat: float) -> tuple[float, float]:
        """A point's place in the photo (pixels from its top left)."""
        x, y = world_pixel(lon, lat, self.zoom)
        return x - self.left, y - self.top


def photo(files: list[ImageryFile], site: Site) -> Image.Image:
    """The site and those around it drawn over the imagery."""
    frame = frame_of(site.bbox)
    image = mosaic(files, frame)
    draw = ImageDraw.Draw(image)
    for shape in site.nearby:
        draw_shape(draw, frame, shape, NEARBY_COLOUR, 2)
    draw_shape(draw, frame, site.outline, SITE_COLOUR, 3)
    return image


def frame_of(bbox: tuple[float, float, float, float]) -> Frame:
    """The closest zoom at which the extent takes at most OUTLINE_SHARE of the photo,
    centred on it."""
    west, south, east, north = bbox
    zoom = MAX_ZOOM
    while zoom > MIN_ZOOM:
        x0, y0 = world_pixel(west, north, zoom)
        x1, y1 = world_pixel(east, south, zoom)
        if max(x1 - x0, y1 - y0) <= PHOTO_PIXELS * OUTLINE_SHARE:
            break
        zoom -= 1
    cx, cy = world_pixel((west + east) / 2, (south + north) / 2, zoom)
    return Frame(zoom, cx - PHOTO_PIXELS / 2, cy - PHOTO_PIXELS / 2)


def world_pixel(lon: float, lat: float, zoom: int) -> tuple[float, float]:
    """A point's web-Mercator pixel at a zoom (from the world's top left)."""
    x, y = mercantile.xy(lon, lat)
    world = TILE_PIXELS * 2**zoom
    return (x / mercantile.CE + 0.5) * world, (0.5 - y / mercantile.CE) * world


def draw_shape(
    draw: ImageDraw.ImageDraw, frame: Frame, shape: dict, colour: str, width: int
) -> None:
    """A GeoJSON shape's lines (an area's rings; a point as a small circle)."""
    if shape["type"] == "Point":
        x, y = frame.pixel(*shape["coordinates"])
        draw.ellipse((x - 4, y - 4, x + 4, y + 4), outline=colour, width=width)
        return
    for line in shape_lines(shape):
        draw.line(
            [frame.pixel(lon, lat) for lon, lat, *_ in line], fill=colour, width=width
        )


def shape_lines(shape: dict) -> list[list[list[float]]]:
    """A GeoJSON shape's lines: a line, an area's rings, each part's."""
    kind, coordinates = shape["type"], shape.get("coordinates") or []
    if kind == "LineString":
        return [coordinates]
    if kind in ("Polygon", "MultiLineString"):
        return list(coordinates)
    if kind == "MultiPolygon":
        return [ring for polygon in coordinates for ring in polygon]
    if kind == "GeometryCollection":
        return [line for part in shape["geometries"] for line in shape_lines(part)]
    return []


# --- The imagery -------------------------------------------------------------


@dataclass(frozen=True)
class ImageryFile:
    minzoom: int
    maxzoom: int
    bounds: tuple[float, float, float, float]
    reader: Reader


def imagery_files() -> list[ImageryFile]:
    """The offline imagery (the map's list), each file opened."""
    files = []
    for entry in imagery_list(OFFLINE_MAPS_DIR):
        if not entry["bounds"]:
            continue
        handle = (OFFLINE_MAPS_DIR / f"{entry['file']}.pmtiles").open("rb")
        bounds = tuple(entry["bounds"])
        files.append(
            ImageryFile(
                entry["minzoom"], entry["maxzoom"], bounds, Reader(MmapSource(handle))
            )
        )  # type: ignore[arg-type]
    return files


def mosaic(files: list[ImageryFile], frame: Frame) -> Image.Image:
    """The photo's ground: the tiles under it, each the best the imagery has
    (black where it has none)."""
    image = Image.new("RGB", (PHOTO_PIXELS, PHOTO_PIXELS), "black")
    first_x, first_y = int(frame.left // TILE_PIXELS), int(frame.top // TILE_PIXELS)
    last_x = int((frame.left + PHOTO_PIXELS) // TILE_PIXELS)
    last_y = int((frame.top + PHOTO_PIXELS) // TILE_PIXELS)
    for x in range(first_x, last_x + 1):
        for y in range(first_y, last_y + 1):
            tile = best_tile(files, frame.zoom, x, y)
            if tile:
                image.paste(
                    tile,
                    (
                        int(x * TILE_PIXELS - frame.left),
                        int(y * TILE_PIXELS - frame.top),
                    ),
                )
    return image


def best_tile(
    files: list[ImageryFile], zoom: int, x: int, y: int
) -> Image.Image | None:
    """A tile from the most detailed file that has it; from a coarser zoom, cut out
    and enlarged, past a file's last zoom. A département's file covers a rectangle
    but holds tiles only inside its outline: the next file then."""
    west, south, east, north = mercantile.bounds(x, y, zoom)
    lon, lat = (west + east) / 2, (south + north) / 2
    covering = [f for f in files if f.minzoom <= zoom and covers(f.bounds, lon, lat)]
    for file in sorted(covering, key=lambda f: -min(zoom, f.maxzoom)):
        source_zoom = min(zoom, file.maxzoom)
        steps = zoom - source_zoom
        data = file.reader.get(source_zoom, x >> steps, y >> steps)
        if data:
            return enlarged(Image.open(io.BytesIO(data)).convert("RGB"), x, y, steps)
    return None


def covers(bounds: tuple[float, float, float, float], lon: float, lat: float) -> bool:
    west, south, east, north = bounds
    return west <= lon <= east and south <= lat <= north


def enlarged(tile: Image.Image, x: int, y: int, steps: int) -> Image.Image:
    """The part of a coarser tile under tile (x, y), `steps` zooms closer, enlarged."""
    if steps == 0:
        return tile
    parts = 2**steps
    size = TILE_PIXELS // parts
    left, top = (x % parts) * size, (y % parts) * size
    return tile.crop((left, top, left + size, top + size)).resize(
        (TILE_PIXELS, TILE_PIXELS)
    )


# --- Contact sheets ----------------------------------------------------------


def contact_sheets(photos: list[Path], name: str) -> list[Path]:
    """The photos sixteen to a sheet, numbered from 1 in each, as <name>-1.png..."""
    per_sheet = SHEET_COLUMNS * SHEET_COLUMNS
    sheets = []
    for start in range(0, len(photos), per_sheet):
        sheet = Image.new(
            "RGB", (SHEET_COLUMNS * SHEET_CELL, SHEET_COLUMNS * SHEET_CELL)
        )
        for number, path in enumerate(photos[start : start + per_sheet]):
            cell = Image.open(path).resize((SHEET_CELL, SHEET_CELL))
            label = ImageDraw.Draw(cell)
            label.rectangle((0, 0, 28, 16), fill="black")
            label.text((4, 3), str(number + 1), fill="white")
            row, column = divmod(number, SHEET_COLUMNS)
            sheet.paste(cell, (column * SHEET_CELL, row * SHEET_CELL))
        path = PHOTOS_DIR / f"{name}-{start // per_sheet + 1}.png"
        sheet.save(path)
        sheets.append(path)
    return sheets


if __name__ == "__main__":
    main()
