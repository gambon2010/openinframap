"""Fork: merging two installations' changes to the same item or layer, field by field
(docs/plans/archive/peer-to-peer-layers.md). Pure.

The fields and the rules are the browser's (web/src/fork/modules/userlayers/state/merge.ts;
merge-cases.json, beside it, checks both), but nobody is there to answer a question: of a
field both changed differently, the caller says whose stays; a thing deleted on one side
and changed on the other stays. Either is given back as a conflict, to be checked.

An item is as the log keeps it: {"id", "layer_id", "geometry", "properties"}; a layer,
{"id", "name", "style"}.
"""

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

Fields = dict[str, Any]
# Whether theirs stays, of a field both changed differently.
TheirsStays = Callable[[str], bool]

DELETED = "deleted"
# A field that isn't there: not the same as one that holds null.
ABSENT = object()
# The symbol code's parts, each merged on its own: its place in the code.
SIDC_PARTS = {
    "scheme": (0, 1),
    "identity": (1, 2),
    "dimension": (2, 3),
    "status": (3, 4),
    "function": (4, 10),
    "echelon": (10, 12),
    "country": (12, 14),
    "order": (14, 15),
}


@dataclass(frozen=True)
class Merged:
    """None: deleted. The conflicts are the fields both changed differently."""

    result: dict | None
    conflicts: list[str]


def merge(base: dict | None, mine: dict | None, theirs: dict | None, theirs_stays: TheirsStays) -> Merged:
    """What an item or a layer becomes, from how it was before both changed it; None on any
    side: it doesn't exist there."""
    if same_state(mine, base):
        return Merged(theirs, [])
    if same_state(theirs, base) or same_state(mine, theirs):
        return Merged(mine, [])
    if mine is None or theirs is None:
        return Merged(mine or theirs, [DELETED])
    fields, conflicts = merge_fields(
        fields_of(base) if base else {}, fields_of(mine), fields_of(theirs), theirs_stays
    )
    return Merged(from_fields(mine["id"], fields), conflicts)


def merge_fields(
    base: Fields, mine: Fields, theirs: Fields, theirs_stays: TheirsStays
) -> tuple[Fields, list[str]]:
    merged: Fields = {}
    conflicts = []
    for field in dict.fromkeys([*base, *mine, *theirs]):
        was, my, their = (side.get(field, ABSENT) for side in (base, mine, theirs))
        if same(my, was):
            value = their
        elif same(their, was) or same(my, their):
            value = my
        else:
            conflicts.append(field)
            value = their if theirs_stays(field) else my
        if value is not ABSENT:
            merged[field] = value
    return merged, conflicts


def fields_of(state: dict) -> Fields:
    """An item's or a layer's fields, flat: "geometry", "properties.name", "modifiers.T",
    "sidc.status", "style.color"..."""
    if "properties" not in state:
        return {"name": state["name"]} | prefixed("style", state["style"])
    properties = dict(state["properties"])
    fields = {"geometry": state["geometry"], "layer": state["layer_id"]}
    if isinstance(properties.get("modifiers"), dict):
        fields |= prefixed("modifiers", properties.pop("modifiers"))
    if isinstance(properties.get("sidc"), str):
        code = properties.pop("sidc")
        fields |= {f"sidc.{part}": code[start:end] for part, (start, end) in SIDC_PARTS.items()}
    return fields | prefixed("properties", properties)


def from_fields(state_id: str, fields: Fields) -> dict:
    """An item or a layer from its flat fields (fields_of's opposite)."""
    if "geometry" not in fields:
        return {"id": state_id, "name": fields["name"], "style": under("style", fields)}
    properties = under("properties", fields)
    if modifiers := under("modifiers", fields):
        properties["modifiers"] = modifiers
    if code := under("sidc", fields):
        properties["sidc"] = "".join(
            code.get(part, "").ljust(end - start, "-") for part, (start, end) in SIDC_PARTS.items()
        )
    return {
        "type": "Feature",
        "id": state_id,
        "layer_id": fields["layer"],
        "geometry": fields["geometry"],
        "properties": properties,
    }


def prefixed(group: str, values: Fields) -> Fields:
    return {f"{group}.{key}": value for key, value in values.items()}


def under(group: str, fields: Fields) -> Fields:
    """The fields of a group, without its name."""
    start = f"{group}."
    return {key.removeprefix(start): value for key, value in fields.items() if key.startswith(start)}


def same_state(one: dict | None, other: dict | None) -> bool:
    if one is None or other is None:
        return one is other
    return same(fields_of(one), fields_of(other))


def same(one: Any, other: Any) -> bool:
    """Whether two values are the same; a yes and a 1 aren't, though Python says so."""
    if isinstance(one, bool) != isinstance(other, bool):
        return False
    if isinstance(one, dict) and isinstance(other, dict):
        return one.keys() == other.keys() and all(same(one[key], other[key]) for key in one)
    if isinstance(one, list) and isinstance(other, list):
        return len(one) == len(other) and all(map(same, one, other))
    return bool(one == other)
