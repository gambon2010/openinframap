"""official_facts.py's queries, on the real database, opt-in like test_answers.py:

OIM_TEST_REAL_DB=1 uv run pytest tests/fork/test_official_facts_sql.py
"""

from __future__ import annotations

import asyncio
import os
from collections.abc import Awaitable, Callable

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection, create_async_engine

from src.fork.official_facts import OWN_KIND, official_facts

pytestmark = pytest.mark.skipif(
    os.environ.get("OIM_TEST_REAL_DB") != "1", reason="opt-in: OIM_TEST_REAL_DB=1"
)

DB_URL = "postgresql+asyncpg://osm:osm@localhost:5432/osm"
# A site with an entry: one of OpenStreetMap's, or one only the list knows.
SITE = """
    SELECT s.kind, coalesce((s.tags->'own_id')::bigint, s.osm_id) AS place, g.number
      FROM official_sign g JOIN site_feature s ON s.id = g.site_id
     WHERE (s.tags ? 'own_id') = :own
     LIMIT 1
"""


def on_the_database[Answer](ask: Callable[[AsyncConnection], Awaitable[Answer]]) -> Answer:
    async def asked() -> Answer:
        engine = create_async_engine(DB_URL)
        try:
            async with engine.connect() as database:
                return await ask(database)
        finally:
            await engine.dispose()

    return asyncio.run(asked())


@pytest.mark.parametrize("own", [False, True])
def test_a_sites_entries_are_found(own: bool):
    async def ask(database: AsyncConnection) -> tuple[str, dict]:
        site = (await database.execute(text(SITE), {"own": own})).mappings().one()
        kind = OWN_KIND if own else site["kind"]
        return site["number"], await official_facts(database, kind, site["place"])

    number, facts = on_the_database(ask)
    assert number in [entry["number"] for entry in facts["entries"]]


def test_anything_else_has_none():
    facts = on_the_database(lambda database: official_facts(database, "dam", 1))
    assert facts["entries"] == []
