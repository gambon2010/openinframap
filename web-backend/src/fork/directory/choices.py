"""Fork: what the directory's filters let one pick: the activities, each with its sector
and branch, and the companies' legal forms."""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

ACTIVITIES = """
    SELECT code, label, division, division_label, section, section_label
      FROM extra.activity ORDER BY code
"""
LEGAL_FORMS = "SELECT code, label FROM extra.legal_form ORDER BY code"


async def choices(database: AsyncConnection) -> dict:
    activities = [row._mapping for row in await database.execute(text(ACTIVITIES))]
    forms = await database.execute(text(LEGAL_FORMS))
    return {
        "activities": levels(activities),
        "legal_forms": [{"code": row.code, "label": row.label} for row in forms],
    }


def levels(activities) -> list[dict]:
    """The sectors ("A"), the branches ("56") and the activities ("56.10A"), the wide ones
    first."""
    sections = {row["section"]: row["section_label"] for row in activities}
    divisions = {row["division"]: row["division_label"] for row in activities}
    codes = {row["code"]: row["label"] for row in activities}
    return [
        {"code": code, "label": label}
        for level in (sections, divisions, codes)
        for code, label in sorted(level.items())
    ]
