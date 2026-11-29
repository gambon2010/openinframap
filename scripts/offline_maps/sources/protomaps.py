"""Fork: offline map source: the background map (streets, places, buildings),
made from an area's OpenStreetMap extract with Protomaps' profile (basemap.py); the
world downloaded from Protomaps' daily build (extract.py)."""

from .source import Source

SOURCE = Source(
    id="protomaps",
    name="Background map",
    title="Background map (Protomaps, from OpenStreetMap)",
    credit="© OpenStreetMap contributors, Protomaps",
    layer="basemap",
    fetch="extract",
    first_zoom=0,
    last_zoom=15,
    address="https://build.protomaps.com",
    format="mvt",
)
