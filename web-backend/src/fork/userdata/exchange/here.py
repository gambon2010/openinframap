"""Fork: an item or a layer another computer changed, as it is here, and what it becomes
with each change that arrives (fold.py)."""

import uuid
from dataclasses import dataclass, field

from sqlalchemy.ext.asyncio import AsyncConnection

from ..changes import change_feature, change_layer, feature_json, layer_json
from ..users import User
from .fold import Fold, fold
from .log import item_changes, layer_changes
from .made import OWN_STYLE, Made, layer_story


@dataclass
class ItemHere:
    id: str
    now: dict | None
    folded: Fold

    def add(self, change: Made) -> dict | None:
        self.folded.add(change)
        return self.folded.state

    async def write(self, db: AsyncConnection, state: dict | None, by: User) -> None:
        if state == self.now:
            return
        op = "feature_update" if state else "feature_delete"
        layer_id = (state or self.now or {})["layer_id"]
        await change_feature(db, op, uuid.UUID(self.id), uuid.UUID(layer_id), state or {}, by, self.now)
        self.now = state


@dataclass
class LayerHere:
    id: str
    now: dict | None
    folded: Fold
    known: list[Made] = field(default_factory=list)

    def add(self, change: Made) -> dict | None:
        self.known = sorted(
            [*(each for each in self.known if each.id != change.id), change], key=lambda each: each.key
        )
        self.folded = fold(layer_story(self.known))
        if self.folded.state is None:
            return None
        style = dict(self.folded.state["style"])
        if self.now and OWN_STYLE in self.now["style"]:
            style[OWN_STYLE] = self.now["style"][OWN_STYLE]
        return {**self.folded.state, "style": style}

    async def write(self, db: AsyncConnection, state: dict | None, by: User) -> None:
        if state is None or state == self.now:
            return
        op = "layer_update" if self.now else "layer_create"
        await change_layer(db, op, uuid.UUID(self.id), state, by, self.now)
        self.now = state


async def item_here(db: AsyncConnection, item_id: str, exists: bool) -> ItemHere:
    if not exists:
        return ItemHere(item_id, None, Fold())
    return ItemHere(
        item_id, await feature_json(db, uuid.UUID(item_id)), fold(await item_changes(db, item_id))
    )


async def layer_here(db: AsyncConnection, layer_id: str) -> LayerHere:
    known = await layer_changes(db, layer_id)
    return LayerHere(layer_id, await layer_json(db, uuid.UUID(layer_id)), fold(layer_story(known)), known)
