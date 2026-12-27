"""Fork: what the directory's filters let one pick: the activities, each with its sector
and branch, the companies' legal forms, what people are in them, the elected officials'
political labels."""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

ACTIVITIES = """
    SELECT code, label, division, division_label, section, section_label
      FROM extra.activity ORDER BY code
"""
OFFICER_ROLES = "SELECT code, label FROM extra.officer_role ORDER BY label"
POLITICAL_LABELS = "SELECT code, label FROM extra.political_label ORDER BY label"
LEGAL_FORMS = "SELECT code, label FROM extra.legal_form ORDER BY code"


async def choices(database: AsyncConnection) -> dict:
    activities = [row._mapping for row in await database.execute(text(ACTIVITIES))]
    return {
        "activities": levels(activities),
        "legal_forms": await named(database, LEGAL_FORMS),
        "roles": await named(database, OFFICER_ROLES),
        "political_labels": await named(database, POLITICAL_LABELS),
    }


async def named(database: AsyncConnection, sql: str) -> list[dict]:
    return [{"code": row.code, "label": row.label} for row in await database.execute(text(sql))]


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
