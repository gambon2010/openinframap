"""Fork: `python -m src.fork.terrain.peak_heights` (the build runs it, after
scripts/osm_objects.py): the altitude of the peaks and passes mapped without one, read
from the terrain, into osm_peak_height (schema/fork/osm-objects.sql) for the landmarks
(landmarks.sql). Without the terrain's files, none."""

import asyncio

from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from ..database import database_url
from .elevations import elevation

WITHOUT_ALTITUDE = """
    SELECT osm_id, ST_X(point) AS lon, ST_Y(point) AS lat
      FROM (SELECT osm_id, ST_Transform(ST_Centroid(geometry), 4326) AS point
              FROM osm_named_way WHERE kind IN ('peak', 'pass') AND ele IS NULL) p
"""
ADD = "INSERT INTO osm_peak_height (osm_id, metres) VALUES (:osm_id, :metres) ON CONFLICT DO NOTHING"


async def main() -> None:
    engine = create_async_engine(database_url())
    async with engine.begin() as database:
        peaks = (await database.execute(text(WITHOUT_ALTITUDE))).all()
        read = [{"osm_id": peak.osm_id, "metres": elevation(peak.lon, peak.lat)} for peak in peaks]
        found = [peak for peak in read if peak["metres"] is not None]
        await database.execute(text("TRUNCATE osm_peak_height"))
        if found:
            await database.execute(text(ADD), found)
    await engine.dispose()
    print(f"{len(found):,} of {len(peaks):,} peaks and passes without an altitude: read from the terrain.")


if __name__ == "__main__":
    asyncio.run(main())
