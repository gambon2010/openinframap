"""
Fork: the linked computers, for the browser. Admins link, name and unlink computers; a
layer's owner shares it with them; anyone here opens a file one of them sent (it says
what it's for: the links decide what it may change).

    GET    /userdata/computers                    this one, its link text, and those linked
    PUT    /userdata/computers/me                 {name, address}
    POST   /userdata/computers                    {text}: the other's link text
    PATCH  /userdata/computers/{id}               {confirmed: true} (the codes match) or {address}
    DELETE /userdata/computers/{id}               ends the link; what was received stays
    GET    /userdata/computers/{id}/file          what it doesn't have yet, for it only
    POST   /userdata/computers/open               a file one of them made
    POST   /userdata/computers/{id}/layers/{layer}  {accept: bool}: a layer it offers
    GET    /userdata/layers/{layer}/computers     {computers: [{id, name, level, received}]}
    PUT    /userdata/layers/{layer}/computers     {computer, level: "view" | "modify" | null}
"""

import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncConnection
from starlette.exceptions import HTTPException
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from .... import Request, get_db
from .. import access
from ..bell import bell
from ..changes import layer_json, one_at_a_time, parse_uuid
from ..installation import identity, rename
from ..layers import read_json
from ..schema import ensure_schema
from ..sharing import owned
from ..users import current_user
from .incoming import accept_layer
from .links import (
    LayerLink,
    Link,
    add_link,
    all_links,
    change_link,
    confirmed_link,
    end_link,
    layer_links,
    set_layer_link,
    stop_sharing,
)
from .messages import open_message, sealed_message
from .sealed import LinkText, compared_code, link_text, read_link_text

LONGEST_NAME = 60


async def computers(request: Request) -> Response:
    db = get_db(request)
    await ensure_schema(db)
    if request.method == "POST":
        require_admin(request)
        text_given = str((await read_json(request)).get("text") or "")
        await add_link(db, read_link_text(text_given), identity())
        await db.commit()
        bell.ring()
    return JSONResponse(await computers_json(db, request))


async def computers_json(db: AsyncConnection, request: Request) -> dict:
    me = identity()
    mine = LinkText(me.id, me.name, me.address, bytes(me.key.public_key))
    levels = await access.levels(db, current_user(request))
    layers = await layer_links(db)
    return {
        "me": {"name": me.name, "address": me.address, "text": link_text(mine)},
        "may_link": current_user(request).is_admin,
        "computers": [
            link_json(link, mine, [each for each in layers if each.installation == link.id], levels)
            for link in await all_links(db)
        ],
    }


def link_json(link: Link, mine: LinkText, layers: list[LayerLink], levels: dict[str, access.Level]) -> dict:
    def seen(each: LayerLink) -> bool:
        return access.at_least(levels.get(each.layer_id, "none"), "view")

    return {
        "id": str(link.id),
        "name": link.name,
        "address": link.address,
        "confirmed": link.confirmed,
        "code": compared_code(mine.public_key, link.public_key),
        "last_heard": link.last_heard.isoformat() if link.last_heard else None,
        "clock_ahead_seconds": link.clock_ahead_seconds,
        "trouble": link.trouble,
        # Shared, those you can see; and those it would like to share.
        "layers": [
            {"id": each.layer_id, "name": each.name, "received": each.received, "waiting": each.gets is None}
            for each in layers
            if each.gives and seen(each)
        ],
        "offers": [
            {"id": each.layer_id, "name": each.name, "level": each.gets} for each in layers if each.is_offer
        ],
    }


def require_admin(request: Request) -> None:
    if not current_user(request).is_admin:
        raise HTTPException(403, "Only an administrator links computers")


async def this_computer(request: Request) -> Response:
    require_admin(request)
    body = await read_json(request)
    name = str(body.get("name") or "").strip()[:LONGEST_NAME]
    if not name:
        raise HTTPException(400, "It needs a name")
    db = get_db(request)
    await ensure_schema(db)
    rename(name, address_of(body))
    bell.ring()
    return JSONResponse(await computers_json(db, request))


def address_of(body: dict) -> str:
    """https://host:port, or nothing."""
    address = str(body.get("address") or "").strip().rstrip("/")
    if address and not address.startswith("https://"):
        raise HTTPException(400, "An address starts with https://, as in the browser")
    return address


async def computer(request: Request) -> Response:
    require_admin(request)
    db = get_db(request)
    await ensure_schema(db)
    installation = parse_uuid(request.path_params["id"], "computer")
    if request.method == "DELETE":
        await end_link(db, installation)
    else:
        body = await read_json(request)
        values: dict[str, Any] = {"confirmed": True} if body.get("confirmed") else {}
        if "address" in body:
            values |= {"address": address_of(body), "trouble": None}
        if not values:
            raise HTTPException(400, "Nothing to change")
        await change_link(db, installation, **values)
    await db.commit()
    bell.ring()
    return JSONResponse(await computers_json(db, request))


async def file_for(request: Request) -> Response:
    db = get_db(request)
    await ensure_schema(db)
    link = await confirmed_link(db, parse_uuid(request.path_params["id"], "computer"))
    data, _ = await sealed_message(db, link, is_file=True)
    await db.commit()
    return Response(data, media_type="application/octet-stream")


async def open_file(request: Request) -> Response:
    db = get_db(request)
    await ensure_schema(db)
    link, _, taken = await open_message(db, await request.body(), opened_by=current_user(request))
    await db.commit()
    bell.ring()
    return JSONResponse(
        {
            "from": link.name,
            "changes": taken.changes,
            "to_check": taken.to_check,
            "new_layers": taken.new_layers,
        }
    )


async def answer_offer(request: Request) -> Response:
    db = get_db(request)
    await ensure_schema(db)
    link = await confirmed_link(db, parse_uuid(request.path_params["id"], "computer"))
    layer_id = str(parse_uuid(request.path_params["layer_id"], "layer id"))
    offer = next((e for e in await layer_links(db, link.id) if e.layer_id == layer_id and e.is_offer), None)
    if offer is None:
        raise HTTPException(404, "That layer isn't offered any more")
    if (await read_json(request)).get("accept"):
        await one_at_a_time(db)
        await accept_layer(db, offer, current_user(request))
    else:
        await set_layer_link(db, link.id, layer_id, refused=True)
    await db.commit()
    bell.ring()
    return JSONResponse(await computers_json(db, request))


async def layer_computers(request: Request) -> Response:
    """The layer's owner's (sharing.py's window shows them under the accounts)."""
    db, layer_id = await owned(request)
    if request.method == "PUT":
        body = await read_json(request)
        link = await confirmed_link(db, parse_uuid(body.get("computer"), "computer"))
        await share(db, link, str(layer_id), body.get("level"))
        await db.commit()
        bell.ring()
    links = {each.installation: each for each in await layer_links(db) if each.layer_id == str(layer_id)}
    return JSONResponse(
        {
            "computers": [
                {
                    "id": str(link.id),
                    "name": link.name,
                    "level": links[link.id].gives if link.id in links else None,
                    "received": link.id in links and links[link.id].received,
                }
                for link in await all_links(db)
                if link.confirmed
            ]
        }
    )


async def share(db: AsyncConnection, link: Link, layer_id: str, level: Any) -> None:
    now = next((each for each in await layer_links(db, link.id) if each.layer_id == layer_id), None)
    if level is None:
        if now:
            await stop_sharing(db, now)
        return
    if level not in ("view", "modify"):
        raise HTTPException(400, "Access is view, modify or none")
    if now and now.received:
        raise HTTPException(400, f"That layer comes from {link.name}: it says who may change it")
    received = (await access.received_layers(db)).get(layer_id)
    if received and received.read_only and level == "modify":
        raise HTTPException(403, f"{received.computer} shares that layer to view only")
    layer = await layer_json(db, uuid.UUID(layer_id))
    name = layer["name"] if layer else ""
    await set_layer_link(db, link.id, layer_id, name=name, gives=level, refused=False)


routes = [
    Route("/userdata/computers", endpoint=computers, methods=["GET", "POST"]),
    Route("/userdata/computers/me", endpoint=this_computer, methods=["PUT"]),
    Route("/userdata/computers/open", endpoint=open_file, methods=["POST"]),
    Route("/userdata/computers/{id}", endpoint=computer, methods=["PATCH", "DELETE"]),
    Route("/userdata/computers/{id}/file", endpoint=file_for),
    Route("/userdata/computers/{id}/layers/{layer_id}", endpoint=answer_offer, methods=["POST"]),
    Route("/userdata/layers/{layer_id}/computers", endpoint=layer_computers, methods=["GET", "PUT"]),
]
