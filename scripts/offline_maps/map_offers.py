"""Fork: offline maps. What the menu's Add table offers an area besides imagery: its
background map (made from OpenStreetMap; the world's, Protomaps' file), its
buildings and roads zoomed out, its terrain; and the downloads (jobs) picking them
makes. The imagery's offers and the table itself: offers.py, which builds on this."""

from __future__ import annotations

from pathlib import Path

from . import basemap, coverage, extract, terrain, ui
from .inventory import Entry
from .jobs import Job
from .regions import Index
from .sources import SENTINEL2, SOURCES
from .tiles import area_km2, load_rings


class MapOffers:
    """The background maps' offers and jobs, and what every offer asks: what's
    there (have), an area's name, size and place (mixed into maps.Maps, which gives
    the methods below that raise)."""

    folder: Path
    index: Index
    entries: list[Entry]

    def within(self, a: str, b: str) -> bool:
        raise NotImplementedError  # maps.Maps

    def name(self, area: str) -> str:
        raise NotImplementedError  # maps.Maps

    def km2(self, area: str) -> float:
        if area == "world":
            return SENTINEL2.sizes["world_land_km2"]
        outline = self.index.outline(area, self.folder)
        return area_km2(load_rings(str(outline))) if outline else 0

    def have(self, source: str, area: str) -> Entry | None:
        return next(
            (
                e
                for e in self.entries
                if e.source == source
                and e.area == area
                and e.status == "done"
                and not e.unit
            ),
            None,
        )

    def latest_build(self) -> tuple[str, int] | None:
        """Protomaps' latest world map (asked once a menu; None offline)."""
        if not hasattr(self, "_latest"):
            self._latest = extract.latest_build()
        return self._latest

    def basemap_offer(self, area: str):
        """The background map: what's there (the OpenStreetMap data's date it was made
        from), or that an area around it covers it; made again from OpenStreetMap."""
        if area == "world":
            return self.world_offer()
        protomaps = SOURCES["protomaps"]
        own = self.have(protomaps.id, area)
        cover = coverage.covered_by(
            protomaps, area, protomaps.last_zoom, self.entries, self.within
        )
        have = extract.edition_date(own.edition) if own else "—"
        if cover and cover.area != area:
            add = f"— (covered by {self.name(cover.area)})"
        elif own:
            add = "again, from OpenStreetMap"
        else:
            add = "z0–15, from OpenStreetMap"
        offered = not add.startswith("—")
        return ["Background map", have, add], (
            lambda: self.basemap_jobs(area)
        ) if offered else None

    def world_offer(self):
        """The world's whole background map: Protomaps' file, offered when there's a
        newer build than the one there."""
        own = self.have(SOURCES["protomaps"].id, "world")
        latest = self.latest_build()
        newest = extract.edition(latest[0]) if latest else ""
        have = extract.edition_date(own.edition) if own else "—"
        if not latest:
            add = "can't reach Protomaps"
        elif own and own.zooms[1] < SOURCES["protomaps"].last_zoom:
            add = f"all zooms, {extract.edition_date(newest)}"
        elif own and own.edition >= newest:
            add = "— (the latest)"
        elif own:
            add = f"newer: {extract.edition_date(newest)}"
        else:
            add = f"z0–15, {extract.edition_date(newest)}"
        offered = latest and not add.startswith("—")
        return ["Background map", have, add], (
            lambda: self.basemap_jobs("world")
        ) if offered else None

    def zoomed_out_offer(self, area: str):
        """The buildings and roads zoomed out of a background map already there (made with
        each download; offered for one made before, or if making them failed)."""
        size = (self.folder / f"{area}.pmtiles").stat().st_size
        job = Job(
            f"Buildings, roads and railways zoomed out, {self.name(area)}",
            ["zoomed-out", "--area", area, "--maps-dir", str(self.folder)],
            kept=round(size * extract.ZOOMED_OUT_SIZE),
            seconds=size * extract.ZOOMED_OUT_SECONDS_PER_BYTE,
        )
        row = [
            "Buildings, roads and railways zoomed out (z6–15)",
            "—",
            ui.human(job.kept),
        ]
        return row, lambda: [job]

    def terrain_offer(self, area: str):
        """The terrain of a background map already there (it comes with each
        download; offered for one made before, or if downloading it failed)."""
        outline = self.index.outline(area, self.folder)
        job = Job(
            f"Terrain, {self.name(area)}",
            [
                "terrain",
                "--area",
                area,
                "--outline",
                str(outline),
                "--maps-dir",
                str(self.folder),
            ],
            kept=self.terrain_bytes(area),
            download=self.terrain_bytes(area),
        )
        row = [
            f"Terrain (contours, shading, 3D; z0–{terrain.MAX_ZOOM})",
            "—",
            ui.human(job.kept),
        ]
        return row, lambda: [job]

    def terrain_bytes(self, area: str) -> int:
        return round(self.km2(area) * terrain.BYTES_PER_KM2)

    def world_low_offer(self):
        """The whole world's background map zoomed out (to zoom 8): every
        country's borders and names, small (like Blue Marble for imagery)."""
        own = self.have("protomaps", "world")
        latest = self.latest_build()
        top = extract.WORLD_LOW_ZOOM
        if (
            own
            and own.zooms[1] >= top
            and (not latest or own.edition >= extract.edition(latest[0]))
        ):
            add = "—"
        elif not latest:
            add = "can't reach Protomaps"
        else:
            add = f"z0–{top}, {extract.edition_date(extract.edition(latest[0]))}"
        have = f"z0–{own.zooms[1]}" if own else "—"
        row = [f"Background map, zoomed out (to {top})", have, add]
        return row, (
            lambda: self.basemap_jobs("world", top)
        ) if latest and add != "—" else None

    def basemap_jobs(self, area: str, maxzoom: int | None = None) -> list[Job] | None:
        """The background map of an area, made from its OpenStreetMap extract with its
        terrain; the world: Protomaps' file (to `maxzoom`, or whole)."""
        if area == "world":
            return self.world_jobs(maxzoom)
        outline = self.index.outline(area, self.folder)
        if not outline:
            ui.say(f"No outline for {self.name(area)} in Geofabrik's index.")
            return None
        km2 = self.km2(area)
        size = round(km2 * basemap.BYTES_PER_KM2)
        argv = [
            "basemap",
            "--area",
            area,
            "--outline",
            str(outline),
            "--maps-dir",
            str(self.folder),
        ]
        return [
            Job(
                f"Background map and terrain, {self.name(area)}, z0–15 (from OpenStreetMap)",
                argv,
                kept=size + self.terrain_bytes(area),
                download=self.terrain_bytes(area),
                seconds=basemap.FIXED_SECONDS + km2 * basemap.SECONDS_PER_KM2,
            )
        ]

    def world_jobs(self, maxzoom: int | None) -> list[Job] | None:
        """Protomaps' world map, to `maxzoom` (cut out) or whole."""
        latest = self.latest_build()
        if not latest:
            ui.say("Can't reach Protomaps (no network?).")
            return None
        build, world_size = latest
        argv = [
            "basemap",
            "--area",
            "world",
            "--build",
            build,
            "--maps-dir",
            str(self.folder),
        ]
        if maxzoom:
            ui.say("Working out its size...")
            size = extract.size(self.folder, build, None, maxzoom) or 0
            argv += ["--maxzoom", str(maxzoom)]
        else:
            size = world_size
            argv += ["--size", str(size)]
        label = f"Background map, World, z0–{maxzoom or 15} ({extract.edition_date(extract.edition(build))})"
        return [Job(label, argv, kept=size, download=size)]
