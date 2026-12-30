"""Fork: the computers linked with this one, and the layers shared with each
(userdata.linked_installation, layer_link: migration 011 says what each column is)."""

import json
import uuid
from dataclasses import dataclass
from typing import Any

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection
from starlette.exceptions import HTTPException

from ..installation import Identity, identity
from .sealed import LinkText


@dataclass(frozen=True)
class Link:
    id: uuid.UUID
    name: str
    public_key: bytes
    address: str
    confirmed: bool
    last_heard: Any
    last_message: int
    clock_ahead_seconds: int
    trouble: str | None


@dataclass(frozen=True)
class LayerLink:
    installation: uuid.UUID
    layer_id: str
    name: str
    gives: str | None
    gets: str | None
    received: bool
    refused: bool
    accepted_by: int | None
    they_have: dict[str, int]

    @property
    def is_offer(self) -> bool:
        """They'd like to share it, nobody has answered."""
        return self.gives is None and self.gets is not None and not self.refused


async def all_links(db: AsyncConnection) -> list[Link]:
    rows = await db.execute(
        text(
            """SELECT l.*, i.name FROM userdata.linked_installation AS l
                 JOIN userdata.installation AS i ON i.id = l.id
                WHERE l.own_id = :me ORDER BY l.linked_at"""
        ),
        {"me": identity().id},
    )
    return [
        Link(
            id=r.id,
            name=r.name,
            public_key=bytes(r.public_key),
            address=r.address,
            confirmed=r.confirmed,
            last_heard=r.last_heard,
            last_message=r.last_message,
            clock_ahead_seconds=r.clock_ahead_seconds,
            trouble=r.trouble,
        )
        for r in rows
    ]


async def find_link(db: AsyncConnection, installation: uuid.UUID) -> Link | None:
    return next((link for link in await all_links(db) if link.id == installation), None)


async def confirmed_link(db: AsyncConnection, installation: uuid.UUID) -> Link:
    link = await find_link(db, installation)
    if link is None:
        raise HTTPException(404, "That computer isn't linked with this one (any more)")
    if not link.confirmed:
        raise HTTPException(409, "Compare the two codes first")
    return link


async def add_link(db: AsyncConnection, other: LinkText, me: Identity) -> None:
    if other.id == me.id:
        raise HTTPException(400, "That's this computer's own link text")
    link = await find_link(db, other.id)
    if link and link.public_key != other.public_key:
        raise HTTPException(409, f"{link.name} is linked with another key: end that link first")
    await name_installation(db, str(other.id), other.name)
    await db.execute(
        text(
            """INSERT INTO userdata.linked_installation (own_id, id, public_key, address)
               VALUES (:me, :id, :key, :address)
               ON CONFLICT (own_id, id) DO UPDATE SET address = EXCLUDED.address"""
        ),
        {"me": me.id, "id": other.id, "key": other.public_key, "address": other.address},
    )


async def name_installation(db: AsyncConnection, installation: str, name: str) -> None:
    await db.execute(
        text(
            """INSERT INTO userdata.installation (id, name) VALUES (:id, :name)
               ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name"""
        ),
        {"id": uuid.UUID(installation), "name": name},
    )


async def change_link(db: AsyncConnection, installation: uuid.UUID, **values: Any) -> None:
    """Set some of its columns (named here in the code, never by a request)."""
    settings = ", ".join(f"{column} = :{column}" for column in values)
    await db.execute(
        text(f"UPDATE userdata.linked_installation SET {settings} WHERE own_id = :me AND id = :id"),
        {**values, "me": identity().id, "id": installation},
    )


async def end_link(db: AsyncConnection, installation: uuid.UUID) -> None:
    """What was already received stays, on both sides."""
    await db.execute(
        text("DELETE FROM userdata.linked_installation WHERE own_id = :me AND id = :id"),
        {"me": identity().id, "id": installation},
    )


async def layer_links(db: AsyncConnection, installation: uuid.UUID | None = None) -> list[LayerLink]:
    """The layers shared with a computer (None: with any), offers and refused ones too."""
    rows = await db.execute(
        text(
            """SELECT * FROM userdata.layer_link
                WHERE own_id = :me AND (CAST(:id AS uuid) IS NULL OR installation = :id)
                ORDER BY lower(name), layer_id"""
        ),
        {"me": identity().id, "id": installation},
    )
    return [
        LayerLink(
            installation=r.installation,
            layer_id=str(r.layer_id),
            name=r.name,
            gives=r.gives,
            gets=r.gets,
            received=r.received,
            refused=r.refused,
            accepted_by=r.accepted_by,
            they_have=r.they_have,
        )
        for r in rows
    ]


async def count_offers(db: AsyncConnection) -> int:
    """The layers the linked computers would like to share, not answered yet."""
    return sum(each.is_offer for each in await layer_links(db))


async def set_layer_link(db: AsyncConnection, installation: uuid.UUID, layer_id: str, **values: Any) -> None:
    """Set some columns of a layer's link, made if there's none."""
    if "they_have" in values:
        values["they_have"] = json.dumps(values["they_have"])
    named = {"name": "", "received": False} | values
    columns = ", ".join(named)
    await db.execute(
        text(
            f"""INSERT INTO userdata.layer_link (own_id, installation, layer_id, {columns})
                VALUES (:me, :installation, :layer, {", ".join(f":{column}" for column in named)})
                ON CONFLICT (own_id, installation, layer_id) DO UPDATE
                    SET {", ".join(f"{column} = EXCLUDED.{column}" for column in values)}"""
        ),
        {**named, "me": identity().id, "installation": installation, "layer": uuid.UUID(layer_id)},
    )


async def drop_layer_link(db: AsyncConnection, installation: uuid.UUID, layer_id: str) -> None:
    await db.execute(
        text(
            """DELETE FROM userdata.layer_link
                WHERE own_id = :me AND installation = :installation AND layer_id = :layer"""
        ),
        {"me": identity().id, "installation": installation, "layer": uuid.UUID(layer_id)},
    )


async def stop_sharing(db: AsyncConnection, link: LayerLink) -> None:
    """Stops at both ends: the other hears of it with the next message, and says so. Until
    then what it still lists isn't an offer."""
    if link.gets is None:
        await drop_layer_link(db, link.installation, link.layer_id)
    else:
        await set_layer_link(db, link.installation, link.layer_id, gives=None, refused=True)
