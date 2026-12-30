"""Fork: taking in what a linked computer sent (outgoing.py): the layers it shares, and
the changes not here yet, each merged into its item (here.py) and logged. Only for the
layers shared with it, or accepted from it; taken in twice, it changes nothing."""

import base64
import json
import time
import uuid
from collections.abc import Collection
from dataclasses import dataclass, field

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection
from starlette.exceptions import HTTPException

from .. import access
from ..changes import apply_change, new_save, parse_time
from ..images import IMAGE_TYPES, MAX_IMAGE_BYTES
from ..installation import installation_id
from ..users import User
from .fold import newly_lost
from .here import ItemHere, LayerHere, item_here, layer_here
from .links import (
    LayerLink,
    Link,
    all_links,
    change_link,
    drop_layer_link,
    layer_links,
    name_installation,
    set_layer_link,
)
from .made import Made, limited_to, read_made
from .outgoing import installation_names
from .to_check import keep_to_check

# A clock further ahead than this is wrong: its changes would win over everyone's for days.
FURTHEST_AHEAD_MS = 24 * 3600 * 1000


@dataclass
class Taken:
    """What a message brought."""

    changes: int = 0
    to_check: int = 0
    new_layers: list[str] = field(default_factory=list)
    # The layers it shares, or how, are not what they were.
    shares_differently: bool = False


async def take_in(db: AsyncConnection, link: Link, message: dict, opened_by: User | None = None) -> Taken:
    """`opened_by`: whoever opened the file, whose the new layers in it become; by the
    network, they wait to be accepted. Under one_at_a_time's lock, committed by the caller."""
    ahead = message["clock"] - time.time_ns() // 1_000_000
    if ahead > FURTHEST_AHEAD_MS:
        raise HTTPException(400, f"The clock of {link.name} is more than a day ahead: set it right first")
    await note_names(db, link, message)
    taken = Taken()
    if message["number"] >= link.last_message:
        taken.shares_differently = await note_layers(db, link, message)
        await change_link(
            db,
            link.id,
            last_message=message["number"],
            clock_ahead_seconds=max(0, ahead // 1000),
            address=link.address or message["address"],
        )
    if opened_by:
        taken.new_layers = await accept_offers(db, link, opened_by)
    await keep_pictures(db, message["images"])
    await take_changes(db, link, [read_made(sent) for sent in message["changes"]], taken)
    return taken


async def note_names(db: AsyncConnection, link: Link, message: dict) -> None:
    """Its name, and those of the computers whose changes it passes on; the linked ones say
    their own."""
    await name_installation(db, str(link.id), str(message["name"]))
    known = {str(each.id) for each in await all_links(db)} | {str(installation_id())}
    for installation, name in message["names"].items():
        if installation not in known:
            await name_installation(db, installation, str(name))


async def note_layers(db: AsyncConnection, link: Link, message: dict) -> bool:
    """What it shares now, and what it has of each layer; whether it shares differently."""
    before = {each.layer_id: each for each in await layer_links(db, link.id)}
    listed = {str(uuid.UUID(layer["id"])): layer for layer in message["layers"]}
    for layer_id, layer in listed.items():
        is_new = {} if layer_id in before else {"received": True}
        they_have = message["have"].get(layer_id, {})
        await set_layer_link(
            db,
            link.id,
            layer_id,
            name=str(layer["name"]),
            gets="modify" if layer["level"] == "modify" else "view",
            they_have=they_have,
            **is_new,
        )
    for layer_id, each in before.items():
        # Not listed any more: it stopped there. One it never listed hasn't got there yet.
        if layer_id not in listed and (each.gets or not each.gives):
            await drop_layer_link(db, link.id, layer_id)
    levels = {layer_id: each.gets for layer_id, each in before.items() if each.gets}
    return levels != {layer_id: layer["level"] for layer_id, layer in listed.items()}


async def accept_offers(db: AsyncConnection, link: Link, user: User) -> list[str]:
    """Every layer it offers that can become this user's; their names."""
    names = []
    for each in await layer_links(db, link.id):
        if each.gives is None and each.gets:
            try:
                await accept_layer(db, each, user)
            except HTTPException:
                continue  # someone else's here: it stays an offer, for them to accept
            names.append(each.name)
    return names


async def accept_layer(db: AsyncConnection, offer: LayerLink, user: User) -> None:
    """The layer becomes this user's here; one they have already goes on with it."""
    layer_id = uuid.UUID(offer.layer_id)
    await access.require(db, user, layer_id, "owner")
    await set_layer_link(
        db,
        offer.installation,
        offer.layer_id,
        gives="modify",
        refused=False,
        accepted_by=int(user.id) if user.id is not None else None,
    )
    row = (
        await db.execute(
            text("SELECT name, style FROM userdata.layer WHERE id = :id AND deleted"), {"id": layer_id}
        )
    ).first()
    if row:
        # Deleted here once: made again as it was, then what's new comes in.
        data = {"name": row.name, "style": row.style}
        change = {"op": "layer_create", "layer_id": offer.layer_id, "data": data}
        await apply_change(db, await new_save(db, user), change, user)


async def keep_pictures(db: AsyncConnection, pictures: list[dict]) -> None:
    for picture in pictures:
        data = base64.b64decode(picture["data"])
        if picture["mime"] not in IMAGE_TYPES or len(data) > MAX_IMAGE_BYTES:
            continue
        await db.execute(
            text(
                """INSERT INTO userdata.image (id, name, mime, data) VALUES (:id, :name, :mime, :data)
                   ON CONFLICT (id) DO NOTHING"""
            ),
            {
                "id": uuid.UUID(picture["id"]),
                "name": picture["name"],
                "mime": picture["mime"],
                "data": data,
            },
        )


async def take_changes(db: AsyncConnection, link: Link, sent: list[Made], taken: Taken) -> None:
    owners = await layers_open_to(db, link)
    allowed = [each for change in sent if (each := limited_to(change, owners))]
    new = await not_here(db, allowed)
    latest = int(time.time() * 1000) + FURTHEST_AHEAD_MS
    if any(change.stamp > latest for change in new):
        raise HTTPException(400, "It holds changes dated more than a day ahead: a computer's clock is wrong")
    things = Things(db, owners)
    await things.find({change.feature_id for change in new if change.feature_id})
    arrived = set()
    logbook = Logbook(db)
    for change in sorted(new, key=lambda each: each.key):
        here = await things.get(change)
        if here is None:
            continue
        before = here.now
        after = here.add(change)
        by = await logbook.user(change, owners)
        await here.write(db, after, by)
        await logbook.log(change, before, after)
        arrived.add(change.id)
    taken.changes = len(arrived)
    for here in things.seen.values():
        taken.to_check += await keep_to_check(db, here, newly_lost(here.folded, arrived))


async def layers_open_to(db: AsyncConnection, link: Link) -> dict[str, int | None]:
    """The layers it may change here, and who owns those that aren't made yet."""
    received = await access.received_layers(db)
    links = [each for each in await layer_links(db, link.id) if each.gives]
    open_to = {
        each.layer_id: each.accepted_by
        for each in links
        if each.received
        or (each.gives == "modify" and not (each.layer_id in received and received[each.layer_id].read_only))
    }
    rows = await db.execute(
        text("SELECT id FROM userdata.layer WHERE deleted AND id = ANY(:ids)"),
        {"ids": [uuid.UUID(layer_id) for layer_id in open_to]},
    )
    deleted = {str(r.id) for r in rows}
    return {layer_id: owner for layer_id, owner in open_to.items() if layer_id not in deleted}


async def not_here(db: AsyncConnection, changes: list[Made]) -> list[Made]:
    """Those not in the log yet, or that say more than what's there (an item that went to a
    layer shared since). One said to be made here that isn't in the log was never made."""
    rows = await db.execute(
        text(
            """SELECT c.origin, c.origin_number, c.before IS NOT NULL AS has_before,
                      c.after IS NOT NULL AS has_after
                 FROM userdata.change AS c
                 JOIN unnest(CAST(:origins AS uuid[]), CAST(:numbers AS bigint[])) AS sent (origin, number)
                   ON sent.origin = c.origin AND sent.number = c.origin_number"""
        ),
        {
            "origins": [uuid.UUID(change.origin) for change in changes],
            "numbers": [change.number for change in changes],
        },
    )
    here = {(str(r.origin), r.origin_number): (r.has_before, r.has_after) for r in rows}
    me = str(installation_id())

    def says_more(change: Made) -> bool:
        has_before, has_after = here.get(change.id, (False, False))
        return (change.before is not None and not has_before) or (change.after is not None and not has_after)

    return [change for change in changes if change.origin != me and says_more(change)]


class Things:
    """The items and layers a message changes, as they are here."""

    def __init__(self, db: AsyncConnection, layers: Collection[str]) -> None:
        self.db = db
        self.layers = layers
        self.seen: dict[str, ItemHere | LayerHere] = {}
        self._layer_of: dict[str, str] = {}

    async def find(self, items: Collection[str]) -> None:
        rows = await self.db.execute(
            text("SELECT id, layer_id FROM userdata.feature WHERE id = ANY(:ids)"),
            {"ids": [uuid.UUID(item) for item in items]},
        )
        self._layer_of = {str(r.id): str(r.layer_id) for r in rows}

    async def get(self, change: Made) -> ItemHere | LayerHere | None:
        """None: an item that's in a layer they may not change."""
        if change.thing not in self.seen:
            if change.layer_id:
                self.seen[change.thing] = await layer_here(self.db, change.layer_id)
            else:
                layer = self._layer_of.get(change.thing)
                if layer is not None and layer not in self.layers:
                    return None
                self.seen[change.thing] = await item_here(self.db, change.thing, exists=layer is not None)
        return self.seen[change.thing]


class Logbook:
    """Logs what arrives: under a save for each person's changes in a row."""

    def __init__(self, db: AsyncConnection) -> None:
        self.db = db
        self._whose: tuple[str, str | None] | None = None
        self._save = 0
        self._names: dict[str, str] = {}

    async def user(self, change: Made, owners: dict[str, int | None]) -> User:
        """Who made it, as shown here ("Alex (Laptop 2)"); a layer new here gets its owner."""
        owner = owners.get(change.layer_id) if change.layer_id else None
        return User(id=str(owner) if owner is not None else None, name=await self.name(change))

    async def name(self, change: Made) -> str:
        if change.origin not in self._names:
            self._names |= {change.origin: ""} | await installation_names(self.db, [change.origin])
        return shown_name(change.author, self._names[change.origin])

    async def log(self, change: Made, before: dict | None, after: dict | None) -> None:
        if self._whose != (change.origin, change.author):
            self._whose = (change.origin, change.author)
            row = await self.db.execute(
                text("INSERT INTO userdata.save (author, origin) VALUES (:author, :origin) RETURNING id"),
                {"author": change.author, "origin": uuid.UUID(change.origin)},
            )
            self._save = row.scalar_one()
        kind = "feature" if change.feature_id else "layer"
        did = "delete" if after is None else "update" if before else "create"
        where = change.layer_id or (after or before or change.after or change.before or {})["layer_id"]
        await self.db.execute(
            text(
                """INSERT INTO userdata.change (save_id, op, layer_id, feature_id, before, after, made_at,
                                                origin, origin_number, stamp, received, outcome)
                   VALUES (:save, :op, :layer, :feature, :before, :after, :made_at,
                           :origin, :number, :stamp, true, :outcome)
                   ON CONFLICT (origin, origin_number) DO UPDATE
                       SET id = EXCLUDED.id, save_id = EXCLUDED.save_id, op = EXCLUDED.op,
                           layer_id = EXCLUDED.layer_id, before = EXCLUDED.before,
                           after = EXCLUDED.after, outcome = EXCLUDED.outcome"""
            ),
            {
                "save": self._save,
                "op": f"{kind}_{did}",
                "layer": uuid.UUID(where),
                "feature": uuid.UUID(change.feature_id) if change.feature_id else None,
                "before": json.dumps(change.before) if change.before else None,
                "after": json.dumps(change.after) if change.after else None,
                "made_at": parse_time(change.made_at),
                "origin": uuid.UUID(change.origin),
                "number": change.number,
                "stamp": change.stamp,
                "outcome": json.dumps(after) if after else None,
            },
        )


def shown_name(author: str | None, computer: str) -> str:
    return " ".join(part for part in (author, f"({computer})" if computer else "") if part)
