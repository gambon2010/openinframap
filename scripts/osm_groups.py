"""Fork: osm_objects.py: the relations grouping an object's pieces, type=site (a
campus's buildings, a church and its churchyard, a group of military works) and
type=building (a building's parts). osmium's export makes a shape of multipolygons
and boundaries only; imposm made one of these too, of their members' ways (France:
about 80, half of them sites shown nowhere else: CRS 36, a regional seat, a fort).
Here, their tags and their members' shapes; load_objects joins them.
"""

import json
import xml.etree.ElementTree as ElementTree
from collections.abc import Iterator
from pathlib import Path

from offline_maps.osm_extract import run_osmium

# osmium's tags-filter expression for them: it keeps their members too.
GROUPS = "r/type=site,building"


def cut_groups(kept: Path, work: Path) -> tuple[Path, Path]:
    """From the cut (osm_objects.py), the groups and their members: the relations as
    OSM XML (their members listed), and every member's shape as GeoJSON, one feature
    a line (untagged ones too: a churchyard's wall can have no tags of its own)."""
    groups, relations, members = (
        work / "groups.osm.pbf",
        work / "groups.osm",
        work / "members.geojsonseq",
    )
    run_osmium("tags-filter", kept, GROUPS, "-o", groups, "--overwrite")
    run_osmium("cat", groups, "-t", "relation", "-o", relations, "--overwrite")
    run_osmium(
        "export", groups, "-f", "geojsonseq", "--keep-untagged", "--geometry-types=linestring,polygon",
        "-a", "type,id", "-x", "print_record_separator=false", "-o", members, "--overwrite",
    )  # fmt: skip
    return relations, members


def group_relations(relations: Path) -> Iterator[tuple[str, dict[str, str], list[str]]]:
    """Each group: its id ("r2366017"), tags, and its members' ids ("w123")."""
    for _, element in ElementTree.iterparse(relations):
        if element.tag != "relation":
            continue
        tags = {tag.get("k", ""): tag.get("v", "") for tag in element.iter("tag")}
        if tags.get("type") in ("site", "building"):
            members = [
                member.get("type", "")[:1] + member.get("ref", "")
                for member in element.iter("member")
            ]
            yield "r" + element.get("id", ""), tags, members
        element.clear()


def member_rows(relations: Path, members: Path) -> Iterator[list[str]]:
    """(group, member, shape as GeoJSON) for every member with a shape (nodes have
    none: a group's shape is its ways' and areas')."""
    shapes = member_shapes(members)
    for group, _, member_ids in group_relations(relations):
        for member in member_ids:
            if member in shapes:
                yield [group, member, shapes[member]]


def member_shapes(members: Path) -> dict[str, str]:
    """Each member's shape (GeoJSON), by its id; an area kept over its line (a closed
    way exported as both)."""
    found: dict[str, str] = {}
    with members.open(encoding="utf-8") as f:
        for line in f:
            feature = json.loads(line)
            properties = feature["properties"]
            osm_id = properties["@type"][0] + str(properties["@id"])
            if osm_id not in found or feature["geometry"]["type"] in (
                "Polygon",
                "MultiPolygon",
            ):
                found[osm_id] = json.dumps(feature["geometry"])
    return found
