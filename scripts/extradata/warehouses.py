"""Fork: extra data (scripts/extra_data.py): the large warehouses of France's classified
installations (the ICPE register, downloaded by georisques_icpe.py): those of the rubriques
for covered and cold warehouses, over 500 t of goods."""

from __future__ import annotations

import functools
import gzip
import json
import re
from dataclasses import dataclass

from .georisques_icpe import GeorisquesICPE, is_operating

COVERED_WAREHOUSE, COLD_WAREHOUSE = "1510", "1511"
VOLUME_UNIT = "m3"
SIRET_DIGITS = 14
# The activities (NAF) that don't say what a warehouse holds: warehousing, landlords,
# carriers, head offices, services, holdings, developers. The others', as a SQL regular
# expression.
TELLING_ACTIVITY = "^(?!(41|49|52|64|68|70|82))"


@dataclass(frozen=True)
class Warehouse:
    """An operating site with a warehouse."""

    aiot: str
    siret: int | None
    name: str
    commune: str
    rubriques: tuple[str, ...]
    volume: int | None  # m³, the largest of its warehouse rubriques'
    seveso: str | None
    updated: str | None
    lon: float
    lat: float
    record: dict


@functools.cache
def read_warehouses() -> tuple[Warehouse, ...]:
    """The warehouses in the register's download for all of France."""
    path = GeorisquesICPE.CACHE / "all.json.gz"
    with gzip.open(path, "rt", encoding="utf-8") as file:
        return warehouses_in(json.load(file))


def warehouses_in(records: list[dict]) -> tuple[Warehouse, ...]:
    return tuple(
        warehouse(record)
        for record in records
        if is_operating(record) and warehouse_rubriques(record)
    )


def warehouse_rubriques(record: dict) -> list[dict]:
    return [
        rubrique
        for rubrique in record.get("rubriques") or []
        if rubrique.get("numeroRubrique") in (COVERED_WAREHOUSE, COLD_WAREHOUSE)
    ]


def warehouse(record: dict) -> Warehouse:
    numbers = {r.get("numeroRubrique") for r in record["rubriques"]}
    siret = re.sub(r"\D", "", record.get("siret") or "")
    return Warehouse(
        aiot=record["codeAIOT"],
        siret=int(siret) if len(siret) == SIRET_DIGITS else None,
        name=" ".join((record.get("raisonSociale") or "").split()),
        commune=record.get("commune") or "",
        rubriques=tuple(sorted(number for number in numbers if number)),
        volume=largest_volume(warehouse_rubriques(record)),
        seveso=record.get("statutSeveso"),
        updated=(record.get("date_maj") or "")[:10] or None,
        lon=record["longitude"],
        lat=record["latitude"],
        record=record,
    )


def largest_volume(rubriques: list[dict]) -> int | None:
    volumes = [
        float(rubrique["quantiteTotale"])
        for rubrique in rubriques
        if rubrique.get("quantiteTotale") and rubrique.get("unite") == VOLUME_UNIT
    ]
    return round(max(volumes)) if volumes else None
