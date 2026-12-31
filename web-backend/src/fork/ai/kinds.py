"""Fork: the kinds of thing the AI programs' tools know (docs/plans/archive/ai-access.md), by the
name said to the model: where each is kept. Critical sites and points of interest have
kinds of their own ("hospital", "pharmacie"), named as in the search box
(../search/nearby.py)."""

from dataclasses import dataclass, field

from sqlalchemy.ext.asyncio import AsyncConnection

from ..search.matching import plain
from ..search.nearby import kinds_named

MAP_UNITS, DEGREES = 3857, 4326


@dataclass(frozen=True)
class Kind:
    name: str
    table: str
    condition: str = "TRUE"
    parameters: dict = field(default_factory=dict)
    # Its geometry's coordinates.
    srid: int = MAP_UNITS
    # SQL: its highest voltage in kV, if it has one.
    kilovolts: str | None = None
    # SQL: which come first, when not the nearest.
    order: str = "NULLIF(to_jsonb(t)->>'name', '')"


POWER_LINE = "power line"
HIGHEST = "t.metres DESC"

MAP_KINDS = [
    Kind("substation", "substation", kilovolts="convert_voltage(t.voltage) / 1000"),
    Kind("distribution substation", "extra.power_substation"),
    Kind("power plant", "power_plant"),
    Kind("generator", "osm_power_generator"),
    Kind(POWER_LINE, "osm_power_line", kilovolts="convert_voltage(t.voltage) / 1000"),
    Kind("pylon", "osm_power_tower"),
    Kind(
        "transformer or switch", "osm_power_switchgear", kilovolts="convert_voltage(t.tags->'voltage') / 1000"
    ),
    Kind("mast", "osm_mast"),
    Kind("radio site", "extra.radio_site"),
    Kind("amateur repeater", "extra.repeater_site"),
    Kind("telecom building", "osm_telecom_building", "t.type <> 'data_center'"),
    Kind("data centre", "osm_telecom_building", "t.type = 'data_center'"),
    Kind("telecom cable", "osm_telecom_cable"),
    Kind("street cabinet", "osm_street_cabinet"),
    Kind("pipeline", "osm_pipeline"),
    Kind("petroleum site", "osm_petroleum_site"),
    Kind("petroleum well", "osm_petroleum_well"),
    Kind("water treatment plant", "osm_water_treatment_plant"),
    Kind("wastewater plant", "osm_wastewater_plant"),
    Kind("water reservoir", "osm_water_reservoir"),
    Kind("water tower", "osm_water_tower"),
    Kind("pumping station", "osm_pumping_station"),
    Kind("depot", "depot"),
    Kind("classified installation", "extra.facility", "t.kind = 'icpe'"),
    Kind("biomethane injection", "extra.facility", "t.kind = 'biomethane_injection'"),
    Kind("peak", "landmark", "t.kind IN ('peak', 'volcano')", order=HIGHEST),
    Kind("mountain pass", "landmark", "t.kind = 'pass'", order=HIGHEST),
    Kind("tall tower", "landmark", "t.kind NOT IN ('peak', 'volcano', 'pass')", order=HIGHEST),
]
SITES = Kind("critical site", "site_feature")
POINTS_OF_INTEREST = Kind("point of interest", "search_poi", srid=DEGREES)
ALL_KINDS = [*MAP_KINDS, SITES, POINTS_OF_INTEREST]
KIND_NAMES = ", ".join(kind.name for kind in ALL_KINDS)


async def kinds_asked(database: AsyncConnection, word: str) -> list[Kind]:
    """The kinds a word names: one of those above, else a kind of site, point of interest or
    radio service, in French or English, singular or plural. Empty: none."""
    asked = plain(word).strip()
    for kind in ALL_KINDS:
        if asked in (kind.name, f"{kind.name}s"):
            return [kind]
    named = await kinds_named(database, asked)
    found = []
    if named["site"]:
        found.append(Kind(word, SITES.table, "t.kind = ANY(:kinds)", {"kinds": named["site"]}))
    if named["poi"]:
        points = POINTS_OF_INTEREST
        found.append(Kind(word, points.table, "t.what = ANY(:kinds)", {"kinds": named["poi"]}, points.srid))
    if named["radio"]:
        services = {"kinds": named["radio"]}
        found.append(Kind(word, "extra.radio_site", "t.services && CAST(:kinds AS text[])", services))
    return found
