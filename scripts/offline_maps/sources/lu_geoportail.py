"""Fork: satellite imagery source: Luxembourg (geoportail.lu)."""

from .source import Source

SOURCE = Source(
    id="lu_geoportail",
    name="geoportail.lu",
    title="Luxembourg (geoportail.lu)",
    credit="© Geoportail Luxembourg (CC0)",
    layer="detailed",
    fetch="tiles",
    first_zoom=12,
    last_zoom=17,
    detail_m=0.1,
    # The path the official map itself uses. Editions go by year (summer flights): there's
    # no "latest" any more.
    address=(
        "https://map.geoportail.lu/wmts-proxy/mapproxy_4_v3/wmts/ortho_2026"
        "/GLOBAL_WEBMERCATOR_4_V3/{z}/{x}/{y}.jpeg"
    ),
    regions=("luxembourg",),
)
