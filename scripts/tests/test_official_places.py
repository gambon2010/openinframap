"""The official lists read (extradata/fuel_stations.py, finess.py): what each entry
becomes."""

from extradata.finess import official_place, places_of, shelter_types
from extradata.fuel_stations import read_stations
from extradata.official_places import LAMBERT_93

STATIONS = """<?xml version="1.0" encoding="ISO-8859-1"?>
<pdv_liste>
  <pdv id="25115001" latitude="4725741.3" longitude="592408.7" cp="25115" pop="A">
    <adresse> Z.A.  les Salines</adresse><ville>Pouilley</ville>
    <horaires automate-24-24="1">
      <jour id="1" nom="Lundi" ferme=""><horaire ouverture="08.00" fermeture="19.00"/></jour>
      <jour id="2" nom="Mardi" ferme=""><horaire ouverture="08.00" fermeture="19.00"/></jour>
      <jour id="3" nom="Mercredi" ferme=""><horaire ouverture="01.00" fermeture="01.00"/></jour>
      <jour id="4" nom="Jeudi" ferme=""/>
      <jour id="5" nom="Vendredi" ferme=""/>
      <jour id="6" nom="Samedi" ferme=""><horaire ouverture="08.00" fermeture="12.00"/></jour>
      <jour id="7" nom="Dimanche" ferme="1"/>
    </horaires>
    <services><service>Laverie</service></services>
    <prix nom="Gazole" id="1" valeur="1.9"/><prix nom="E10" id="5" valeur="1.9"/>
  </pdv>
  <pdv id="85170009" latitude="4676500" longitude="-150500" cp="85170" pop="R"/>
  <pdv id="1" latitude="" longitude="" cp="01000" pop="R"/>
</pdv_liste>""".encode("latin1")


def test_a_fuel_station_what_it_sells_and_when_its_shop_is_open():
    station, *_ = read_stations(STATIONS)
    assert (round(station.y, 5), round(station.x, 5), station.exact) == (
        47.25741,
        5.92409,
        True,
    )
    assert station.address == "Z.A. les Salines"
    assert station.details == {
        "fuels": ["E10", "Gazole"],
        "services": ["Laverie"],
        "day_and_night": True,
        "opening_hours": "Mo-Tu 08:00-19:00; Sa 08:00-12:00; Su off",
        "motorway": True,
    }


def test_a_rounded_position_is_not_exact_and_none_is_left_out():
    stations = list(read_stations(STATIONS))
    assert [station.number for station in stations] == ["25115001", "85170009"]
    assert not stations[1].exact and stations[1].details == {}


COMPANY = {
    "siren": "260104631",
    "denominationLonguePmSmsse": "ASSOCIATION X",
    "denominationPm": "X",
}


def health_place(code: str, position: dict) -> dict:
    address = {
        "usageAdresse": "03",
        "ligneQuatre": "12 RUE DU LYCEE",
        "codePostal": "01000",
        "ligneAcheminement": "BOURG EN BRESSE",
        "coordonneesGeographique": position,
    }
    return {
        "informationsGeneralesEGE": {
            "numFinessEge": "010008183",
            "nomEgeLong": "CHRS X",
            "nomEgeCourt": "X",
            "siret": "26010463100012",
            "dateOuverture": "1991-01-01",
        },
        "categorieentiteGeographiqueExercice": code,
        "adresse": [{"usageAdresse": "06"}, address],
        "contact": [{"telecom": {"telephone": "0474226685"}}],
    }


def activity(
    public: str, *capacities: tuple[str, str], youngest=None, oldest=None
) -> dict:
    return {
        "nature": {
            "caracteristiquesSpecifiques": {
                "ageMinAutorise": youngest,
                "ageMaxAutorise": oldest,
                "typeActiviteAMSR": {"public": public},
            }
        },
        "capacite": [
            {"statutCapacite": state, "nombre": count, "uniteMesureCapacite": "02"}
            for state, count in capacities
        ],
    }


SCORED = {
    "directionLatitude": "46.2",
    "directionLongitude": "5.2",
    "cleInInteropBAN": "01053_2380_00012",
    "scoreBAN": "0.96",
}


def test_a_shelter_who_its_for_and_how_many_places():
    activities = [
        activity("831", ("08", "12"), ("09", "10")),
        activity("840", ("08", "5"), youngest="18", oldest="60"),
    ]
    place = official_place(health_place("214", SCORED), COMPANY, activities)
    assert (place.kind, place.exact, place.siret) == ("shelter", True, "26010463100012")
    assert place.details == {
        "category": "Centre d'hébergement et de réinsertion sociale (CHRS)",
        "operator": "ASSOCIATION X",
        "publics": ["Femmes victimes de violence", "Personnes sans domicile"],
        "ages": [18, 60],
        "places": 15,
        "types": ["homeless", "women"],
    }


def test_an_older_position_in_frances_grid_is_not_exact():
    place = official_place(
        health_place("620", {"coordonneeX": "880472.8", "coordonneeY": "6589614.9"}),
        COMPANY,
        [],
    )
    assert (place.kind, place.srid, place.exact) == ("pharmacy", LAMBERT_93, False)
    assert official_place(health_place("620", {}), COMPANY, []) is None


def test_places_installed_over_authorised():
    assert places_of(activity("840", ("08", "12"), ("09", "10"))) == 10
    assert places_of(activity("840", ("08", "12"))) == 12
    assert places_of(activity("840")) == 0


def test_only_shelters_have_types():
    assert shelter_types("500", ["831"]) == []
    assert shelter_types("177", ["800"]) == ["children"]
