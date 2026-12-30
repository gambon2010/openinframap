"""
Fork: exchanges by the network (docs/plans/archive/peer-to-peer-layers.md). A computer
that has the other's address sends it what's new and gets what's new there in the answer;
with nothing to tell, the other holds its answer until something is saved there, so one
reachable side is enough. The other's certificate isn't checked (nobody signs them): the
messages are sealed for its key, whoever answers.

    POST /peer/exchange    a sealed message; the answer is one too
"""

import asyncio
import contextlib
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable, Collection
from functools import partial

import httpx
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine
from starlette.exceptions import HTTPException
from starlette.responses import Response
from starlette.routing import Route

from .... import Request
from ..bell import bell, wait_for
from ..schema import ensure_schema
from .links import Link, all_links, change_link, confirmed_link
from .messages import open_message, sealed_message

PATH = "/peer/exchange"
# Seconds an answer is held for news, and before trying again a computer that can't be
# reached or that nothing gets through to.
HOLD = 25.0
RETRY = 30.0
TIMEOUT = httpx.Timeout(10.0, read=HOLD + 35.0)
GENERIC_USER_AGENT = "offline-map/1.0"
# Of what the other answers, in the window.
LONGEST_TROUBLE = 200


async def exchange(request: Request) -> Response:
    """Another computer's message: taken in, then what's new here for it, held until there
    is something when it had nothing to tell either."""
    engine: AsyncEngine = request.scope["state"]["db_engine"]
    rung = bell.listen()
    try:
        link, message = await opened(engine, await request.body())
        answer, told = await message_for(engine, link.id)
        known = message["heard"] == levels_told(told)
        if known and not message["changes"] and not told["changes"]:
            answer = await held_answer(engine, link.id, told, rung) or answer
    finally:
        bell.leave(rung)
    return Response(answer, media_type="application/octet-stream")


async def opened(engine: AsyncEngine, data: bytes) -> tuple[Link, dict]:
    """A message taken in, and the open pages told."""
    async with engine.connect() as db:
        await ensure_schema(db)
        link, message, taken = await open_message(db, data)
        await db.commit()
    if taken.changes or taken.shares_differently:
        bell.ring()
    # Changes that aren't taken (a layer to view only...) come again each time.
    return link, {**message, "is_stuck": bool(message["changes"]) and not taken.changes}


async def message_for(engine: AsyncEngine, installation: uuid.UUID) -> tuple[bytes, dict]:
    async with engine.connect() as db:
        link = await confirmed_link(db, installation)
        sealed = await sealed_message(db, link, is_file=False)
        await db.commit()
        return sealed


def levels_told(message: dict) -> dict[str, str]:
    return {layer["id"]: layer["level"] for layer in message["layers"]}


def says_more(now: dict, before: dict) -> bool:
    return bool(now["changes"]) or levels_told(now) != levels_told(before)


async def held_answer(
    engine: AsyncEngine, installation: uuid.UUID, told: dict, rung: asyncio.Event
) -> bytes | None:
    """The answer once there's something new to say; None: nothing in the time it's held."""
    clock = asyncio.get_running_loop()
    until = clock.time() + HOLD
    while (left := until - clock.time()) > 0:
        if not await wait_for(rung, left):
            return None
        answer, now = await message_for(engine, installation)
        if says_more(now, told):
            return answer
    return None


@contextlib.asynccontextmanager
async def exchanging(engine: AsyncEngine) -> AsyncIterator[None]:
    """While the backend runs: an exchange kept going with each linked computer that has an
    address."""
    async with httpx.AsyncClient(
        verify=False, trust_env=False, timeout=TIMEOUT, headers={"User-Agent": GENERIC_USER_AGENT}
    ) as client:
        running = asyncio.create_task(follow_links(engine, client))
        try:
            yield
        finally:
            await stop([running])


async def stop(tasks: Collection[asyncio.Task]) -> None:
    for task in tasks:
        task.cancel()
    await asyncio.gather(*tasks, return_exceptions=True)


async def follow_links(engine: AsyncEngine, client: httpx.AsyncClient) -> None:
    """An exchange started for each address, and stopped when it's changed or the link ended."""
    running: dict[tuple[uuid.UUID, str], asyncio.Task] = {}
    rung = bell.listen()
    try:
        while True:
            # None: the database can't be asked (being replaced...): they go on as they are.
            wanted = await addresses(engine)
            if wanted is not None:
                await stop([running.pop(each) for each in list(running) if each not in wanted])
                for link_id, address in wanted - running.keys():
                    task = keep_exchanging(engine, client, link_id, address)
                    running[link_id, address] = asyncio.create_task(task)
            await wait_for(rung, RETRY)
    finally:
        bell.leave(rung)
        await stop(list(running.values()))


async def addresses(engine: AsyncEngine) -> set[tuple[uuid.UUID, str]] | None:
    try:
        async with engine.connect() as db:
            await ensure_schema(db)
            links = await all_links(db)
    except (SQLAlchemyError, OSError):
        return None
    return {(link.id, link.address) for link in links if link.confirmed and link.address}


async def keep_exchanging(
    engine: AsyncEngine, client: httpx.AsyncClient, installation: uuid.UUID, address: str
) -> None:
    last_told: list[dict] = []
    while True:
        try:
            told, is_stuck = await exchange_once(engine, client, installation, address)
        except (httpx.HTTPError, HTTPException) as failed:
            await note_trouble(engine, installation, words_for(failed))
            await asyncio.sleep(RETRY)
        except (SQLAlchemyError, OSError):
            await asyncio.sleep(RETRY)  # the database is being replaced
        else:
            # The same changes told twice: they aren't taken there.
            if is_stuck or (told and told == last_told):
                await asyncio.sleep(RETRY)
            last_told = told


async def exchange_once(
    engine: AsyncEngine, client: httpx.AsyncClient, installation: uuid.UUID, address: str
) -> tuple[list[dict], bool]:
    """One message there and its answer: the changes told, and whether those it sent
    couldn't be taken."""
    rung = bell.listen()
    try:
        data, told = await message_for(engine, installation)
        response = await answered(client, address, data, partial(has_more, engine, installation, told), rung)
    finally:
        bell.leave(rung)
    if response is None:
        return told["changes"], False
    if response.status_code != httpx.codes.OK:
        raise HTTPException(response.status_code, response.text[:LONGEST_TROUBLE])
    _, message = await opened(engine, response.content)
    return told["changes"], message["is_stuck"]


async def has_more(engine: AsyncEngine, installation: uuid.UUID, told: dict) -> bool:
    _, now = await message_for(engine, installation)
    return now["changes"] != told["changes"] or levels_told(now) != levels_told(told)


async def answered(
    client: httpx.AsyncClient,
    address: str,
    data: bytes,
    is_out_of_date: Callable[[], Awaitable[bool]],
    rung: asyncio.Event,
) -> httpx.Response | None:
    """The answer; None once there's something newer to tell here: it's let go."""
    asked = asyncio.create_task(client.post(f"{address}{PATH}", content=data))
    try:
        while True:
            ringing = asyncio.create_task(rung.wait())
            await asyncio.wait({asked, ringing}, return_when=asyncio.FIRST_COMPLETED)
            ringing.cancel()
            if asked.done():
                return asked.result()
            rung.clear()
            if await is_out_of_date():
                return None
    finally:
        await stop([asked])


def words_for(failed: httpx.HTTPError | HTTPException) -> str:
    if isinstance(failed, HTTPException):
        return failed.detail
    if isinstance(failed, httpx.TimeoutException):
        return "It doesn't answer"
    return "It can't be reached"


async def note_trouble(engine: AsyncEngine, installation: uuid.UUID, trouble: str) -> None:
    with contextlib.suppress(SQLAlchemyError, OSError):  # said again at the next try
        async with engine.connect() as db:
            await change_link(db, installation, trouble=trouble)
            await db.commit()


routes = [Route(PATH, endpoint=exchange, methods=["POST"])]
