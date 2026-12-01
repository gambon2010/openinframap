"""scripts/extradata/anfr.py: France's radio sites from the ANFR's tables."""

from extradata.anfr import degrees, radio_sites, services


def test_a_support_s_services_the_most_telling_first():
    # A mast with mobile networks and a professional radio repeater: a radio network.
    assert services(["LTE 800", "PMR", "GSM 900"]) == ["radio_network", "mobile"]
    assert services(["FM", "RDF DVB-T", "FH"]) == ["broadcast", "link"]
    assert services(["GSM R"]) == ["railway"]
    # LTE's private networks are radio networks, not mobile ones.
    assert services(["LTE 700 P"]) == ["radio_network"]
    assert services(["BLR LTE 3500"]) == ["link"]
    assert services(["EM/REC"]) == ["other"]
    assert services([]) == []


def test_a_position_from_degrees_minutes_seconds_and_hemisphere():
    support = {"COR_NB_DG_LAT": "46", "COR_NB_MN_LAT": "0", "COR_NB_SC_LAT": "13", "COR_CD_NS_LAT": "N",
               "COR_NB_DG_LON": "0", "COR_NB_MN_LON": "21", "COR_NB_SC_LON": "19", "COR_CD_EW_LON": "W"}  # fmt: skip
    lon, lat = degrees(support)
    assert round(lat, 5) == 46.00361 and round(lon, 5) == -0.35528


def test_a_row_per_support_with_all_its_stations_systems_and_operators():
    supports = [{"SUP_ID": "74167", "STA_NM_ANFR": "0162290002", "NAT_ID": "23", "SUP_NM_HAUT": "41",
                 "ADR_LB_LIEU": "La Range", "ADR_LB_ADD1": "", "ADR_LB_ADD2": "", "ADR_LB_ADD3": "",
                 "COM_CD_INSEE": "16404", "COR_NB_DG_LAT": "46", "COR_NB_MN_LAT": "0", "COR_NB_SC_LAT": "13",
                 "COR_CD_NS_LAT": "N", "COR_NB_DG_LON": "0", "COR_NB_MN_LON": "21", "COR_NB_SC_LON": "19",
                 "COR_CD_EW_LON": "E"}]  # fmt: skip
    stations = [{"STA_NM_ANFR": "0162290002", "ADM_ID": "7"}]
    transmitters = [
        {"STA_NM_ANFR": "0162290002", "EMR_LB_SYSTEME": "PMR"},
        {"STA_NM_ANFR": "0162290002", "EMR_LB_SYSTEME": "LTE 800"},
        {"STA_NM_ANFR": "0162290002", "EMR_LB_SYSTEME": "PMR"},
    ]
    # The same support again for another station: one site, both stations' systems.
    supports.append({**supports[0], "STA_NM_ANFR": "0162290003"})
    stations.append({"STA_NM_ANFR": "0162290003", "ADM_ID": "8"})
    transmitters.append({"STA_NM_ANFR": "0162290003", "EMR_LB_SYSTEME": "FM"})
    operators = {"7": "TDF", "8": "Towercast"}
    (row,) = radio_sites(
        supports, stations, transmitters, operators, {"23": "Pylône autostable"}
    )
    assert row[:9] == (74167, ["0162290002", "0162290003"], "Pylône autostable", 41.0, "La Range", "16404",
                       ["radio_network", "broadcast", "mobile"], ["FM", "LTE 800", "PMR"],
                       ["TDF", "Towercast"])  # fmt: skip
