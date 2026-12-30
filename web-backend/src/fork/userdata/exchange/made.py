"""Fork: a change as it goes from computer to computer: what it was made on and what it
gave, there. Pure."""

import uuid
from collections.abc import Collection, Iterable, Iterator
from dataclasses import dataclass, replace

from starlette.exceptions import HTTPException

# Of a layer's style: each computer's own, never sent.
OWN_STYLE = "locked"

Key = tuple[int, str, int]


@dataclass(frozen=True)
class Made:
    origin: str
    number: int
    stamp: int
    # The layer changed; None: an item was.
    layer_id: str | None
    feature_id: str | None
    before: dict | None
    after: dict | None
    made_at: str
    author: str | None

    @property
    def key(self) -> Key:
        """Its place among all changes, the same on every computer."""
        return (self.stamp, self.origin, self.number)

    @property
    def id(self) -> tuple[str, int]:
        return (self.origin, self.number)

    @property
    def thing(self) -> str:
        """The item or the layer it changed."""
        return self.feature_id or self.layer_id or ""


def limited_to(change: Made, layers: Collection[str]) -> Made | None:
    """The change as these layers see it: an item taken elsewhere is gone for them, one
    from elsewhere is new. None: nothing of theirs."""
    if change.layer_id:
        return change if change.layer_id in layers else None
    before = change.before if change.before and change.before["layer_id"] in layers else None
    after = change.after if change.after and change.after["layer_id"] in layers else None
    return replace(change, before=before, after=after) if before or after else None


def layer_story(changes: Iterable[Made]) -> Iterator[Made]:
    """One layer's changes, as the others are told them: without what's each computer's own
    (its lock, deleting it: made again, it goes on from what it was)."""
    deleted = None
    for change in changes:
        if change.after is None:
            deleted = change.before
            continue
        before, after = without_own(change.before or deleted), without_own(change.after)
        if before != after:
            yield replace(change, before=before, after=after)


def without_own(layer: dict | None) -> dict | None:
    if layer is None:
        return None
    style = {key: value for key, value in layer["style"].items() if key != OWN_STYLE}
    return {**layer, "style": style}


def made_json(change: Made) -> dict:
    return {
        "origin": change.origin,
        "number": change.number,
        "stamp": change.stamp,
        "layer": change.layer_id,
        "feature": change.feature_id,
        "before": change.before,
        "after": change.after,
        "made_at": change.made_at,
        "author": change.author,
    }


def read_made(sent: dict) -> Made:
    """A change as another computer sent it; refused (400) when it isn't one."""
    try:
        layer_id, feature_id = sent["layer"], sent["feature"]
        change = Made(
            origin=str(uuid.UUID(sent["origin"])),
            number=int(sent["number"]),
            stamp=int(sent["stamp"]),
            layer_id=str(uuid.UUID(layer_id)) if layer_id else None,
            feature_id=str(uuid.UUID(feature_id)) if feature_id else None,
            before=read_state(sent["before"], feature_id or layer_id, bool(feature_id)),
            after=read_state(sent["after"], feature_id or layer_id, bool(feature_id)),
            made_at=str(sent["made_at"]),
            author=str(sent["author"]) if sent["author"] else None,
        )
    except (KeyError, TypeError, ValueError, AttributeError):
        raise HTTPException(400, "A change in it can't be read")
    if bool(change.layer_id) == bool(change.feature_id):
        raise HTTPException(400, "A change in it can't be read")
    return change


def read_state(sent: dict | None, thing_id: str, is_item: bool) -> dict | None:
    """An item or a layer, with only what one has."""
    if sent is None:
        return None
    if not is_item:
        return {"id": str(uuid.UUID(thing_id)), "name": str(sent["name"]), "style": dict(sent["style"])}
    if not isinstance(sent["geometry"], dict):
        raise ValueError("a geometry is an object")
    return {
        "type": "Feature",
        "id": str(uuid.UUID(thing_id)),
        "layer_id": str(uuid.UUID(sent["layer_id"])),
        "geometry": sent["geometry"],
        "properties": dict(sent["properties"]),
    }
