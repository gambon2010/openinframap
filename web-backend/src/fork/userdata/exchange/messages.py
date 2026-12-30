"""Fork: a message from its making to its taking in, sealed in between: the same by file
(computers.py) and by the network (network.py)."""

from datetime import datetime, timezone

from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncConnection
from starlette.exceptions import HTTPException

from ..changes import one_at_a_time
from ..installation import identity
from ..users import User
from .incoming import Taken, take_in
from .links import Link, change_link, confirmed_link
from .outgoing import make_message
from .sealed import box_with, read_envelope, seal, unseal


async def sealed_message(db: AsyncConnection, link: Link, is_file: bool) -> tuple[bytes, dict]:
    """What to send to a linked computer, sealed, and in clear."""
    me = identity()
    message = await make_message(db, link, is_file)
    return seal(message, me.id, link.id, box_with(me.key, link.public_key)), message


async def open_message(
    db: AsyncConnection, data: bytes, opened_by: User | None = None
) -> tuple[Link, dict, Taken]:
    """Takes in what a linked computer sent; committed by the caller. Only the box of a
    computer linked with this one opens."""
    me = identity()
    envelope = read_envelope(data)
    if envelope.receiver != me.id:
        raise HTTPException(400, "It was made for another computer")
    link = await confirmed_link(db, envelope.sender)
    message = unseal(envelope, box_with(me.key, link.public_key))
    await one_at_a_time(db)
    try:
        taken = await take_in(db, link, message, opened_by)
    except (KeyError, TypeError, ValueError, AttributeError, DBAPIError):
        # A linked computer sent something that isn't what this app sends: all or nothing.
        await db.rollback()
        raise HTTPException(400, "What it holds can't be read")
    await change_link(db, link.id, last_heard=datetime.now(timezone.utc), trouble=None)
    return link, message, taken
