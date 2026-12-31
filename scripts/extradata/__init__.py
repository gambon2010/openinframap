"""
Fork: extra data, infrastructure from outside OpenStreetMap (scripts/extra_data.py
is the command line). base.py has what every source shares; each source is a
file (a Source class). To add one: a file here, and a line in SOURCES below.
"""

from .agence_ore import FranceAgenceORE
from .anfr import AnfrRadioSites
from .ban import BanAddresses
from .base import Source
from .communes import FrenchCommunes
from .depots import FrenchDepots
from .elected import ElectedOfficials
from .finess import Finess
from .france import FrenchSource
from .fuel_stations import FuelStations
from .georisques_icpe import GeorisquesICPE
from .ign_sheets import IgnMapSheets
from .inpi_rne import InpiOfficers
from .ref_repeaters import AmateurRepeaters
from .sirene import SireneCompanies

SOURCES: dict[str, Source] = {
    source.id: source
    for source in [
        FranceAgenceORE(),
        GeorisquesICPE(),
        FrenchCommunes(),
        AnfrRadioSites(),
        AmateurRepeaters(),
        BanAddresses(),
        SireneCompanies(),
        InpiOfficers(),
        ElectedOfficials(),
        IgnMapSheets(),
        FrenchDepots(),
        Finess(),
        FuelStations(),
    ]
}

__all__ = [
    "SOURCES",
    "AmateurRepeaters",
    "AnfrRadioSites",
    "BanAddresses",
    "ElectedOfficials",
    "FranceAgenceORE",
    "FrenchCommunes",
    "FrenchDepots",
    "FrenchSource",
    "GeorisquesICPE",
    "IgnMapSheets",
    "InpiOfficers",
    "SireneCompanies",
]
