"""scripts/extradata/elected.py: the register's files found in data.gouv.fr's answer, a
mandate read from each kind of file (rows as the files have them, made-up people), and
which are kept for a region."""

from extradata.elected import COLUMNS, covered, mandate, register_files


def values(kind: str, row: dict) -> dict:
    return dict(zip(COLUMNS, mandate(kind, row)))


PERSON = {
    "Nom de l'élu": "MARTIN",
    "Prénom de l'élu": "Jean-Paul",
    "Code sexe": "M",
    "Date de naissance": "1964-03-25",
    "Code de la catégorie socio-professionnelle": "74",
    "Libellé de la catégorie socio-professionnelle": "Ancien cadre",
    "Date de début du mandat": "2026-03-15",
}


def councillor(office="", since="", commune="67300", department="67", **more) -> dict:
    return (
        PERSON
        | {
            "Code du département": department,
            "Code de la collectivité à statut particulier": "",
            "Code de la commune": commune,
            "Libellé de la commune": "Molsheim",
            "Libellé de la fonction": office,
            "Date de début de la fonction": since,
        }
        | more
    )


# --- The files ------------------------------------------------------------------


def resource(title: str) -> dict:
    return {
        "title": title,
        "format": "csv",
        "url": f"https://static.data.gouv.fr/x/{title}",
    }


def test_each_file_s_kind_from_the_end_of_its_title():
    answer = {
        "resources": [
            resource("elus-conseillers-municipaux-cm.csv"),
            resource("elus-conseillers-des-francais-de-letranger-consfde.csv"),
        ]
    }
    assert register_files(answer) == {
        "cm": "https://static.data.gouv.fr/x/elus-conseillers-municipaux-cm.csv",
        "consfde": "https://static.data.gouv.fr/x/elus-conseillers-des-francais-de-letranger-consfde.csv",
    }


def test_the_mayors_file_is_left_out_the_councillors_file_has_them():
    answer = {
        "resources": [resource("elus-maires-mai.csv"), resource("elus-deputes-dep.csv")]
    }
    assert list(register_files(answer)) == ["dep"]


def test_a_file_of_a_kind_not_known_is_left_out():
    # A new kind of mandate would need its columns read (KINDS): not guessed.
    answer = {"resources": [resource("elus-nouveaux-xyz.csv"), resource("notice.pdf")]}
    assert register_files(answer) == {}


# --- A mandate ------------------------------------------------------------------


def test_a_municipal_councillor_in_their_commune():
    found = values("cm", councillor())
    assert found == {
        "kind": "cm",
        "office": None,
        "commune": "67300",
        "area_code": "67300",
        "area_name": "Molsheim",
        "last_name": "MARTIN",
        "first_name": "Jean-Paul",
        "sex": "M",
        "born": "1964-03-25",
        "profession": "Ancien cadre",
        "mandate_since": "2026-03-15",
        "office_since": None,
    }


def test_a_mayor_is_the_councillor_whose_office_is_maire():
    found = values("cm", councillor(office="Maire", since="2026-03-20"))
    assert (found["office"], found["office_since"]) == ("Maire", "2026-03-20")


def test_a_community_councillor_in_their_epci_and_from_their_commune():
    row = PERSON | {
        "Code du département": "67",
        "N° SIREN": "246700488",
        "Libellé de l'EPCI": "Cc De La Région De Molsheim-Mutzig",
        "Code de la commune de rattachement": "67300",
        "Libellé de la fonction": "2eme Vice-président du conseil communautaire",
        "Date de début de la fonction": "2026-04-02",
    }
    found = values("epci", row)
    assert (found["commune"], found["area_code"], found["area_name"]) == (
        "67300",
        "246700488",
        "Cc De La Région De Molsheim-Mutzig",
    )
    assert found["office"] == "2eme Vice-président du conseil communautaire"


def test_a_departmental_councillor_in_their_canton():
    row = PERSON | {
        "Code du département": "6AE",
        "Code du canton": "6713",
        "Libellé du canton": "Molsheim",
        "Libellé de la fonction": "",
        "Date de début de la fonction": "",
    }
    found = values("cd", row)
    assert (found["commune"], found["area_code"], found["area_name"]) == (
        None,
        "6713",
        "Molsheim",
    )


def test_a_deputy_in_their_constituency_without_an_office():
    row = PERSON | {
        "Code du département": "67",
        "Code de la collectivité à statut particulier": "",
        "Code de la circonscription législative": "6706",
        "Libellé de la circonscription législative": "6Ème Circonscription",
    }
    found = values("dep", row)
    assert (found["area_code"], found["area_name"], found["office"]) == (
        "6706",
        "6Ème Circonscription",
        None,
    )


def test_a_senator_for_their_departement_or_collectivity():
    row = PERSON | {
        "Code du département": "",
        "Libellé du département": "",
        "Code de la collectivité à statut particulier": "972",
        "Libellé de la collectivité à statut particulier": "Martinique",
    }
    assert values("sen", row)["area_code"] == "972"
    assert values("sen", row)["area_name"] == "Martinique"


def test_a_european_mp_has_no_area():
    found = values("rpe", PERSON)
    assert (found["commune"], found["area_code"], found["area_name"]) == (
        None,
        None,
        None,
    )


# --- The region's -----------------------------------------------------------------


def test_a_commune_s_mandate_in_its_communes_departement():
    assert covered("cm", councillor()) == ("67",)
    assert covered("cm", councillor(commune="2A004", department="2A")) == ("2A",)
    assert covered("cm", councillor(commune="97411", department="974")) == ("974",)


def test_the_commune_places_it_when_the_departement_is_left_blank():
    # 3,530 councillors' département is blank: Martinique's, Polynesia's...
    assert covered("cm", councillor(commune="97209", department="")) == ("972",)


def test_a_departement_s_code_written_without_its_zero():
    row = PERSON | {"Code de la section départementale": "1", "Code de la région": "84"}
    assert covered("cr", row) == ("01",)


def test_alsace_s_and_lyon_s_collectivities_in_their_departements():
    alsace = PERSON | {"Code du département": "6AE", "Code du canton": "6713"}
    lyon = PERSON | {"Code de la section départementale": "69M"}
    assert covered("cd", alsace) == ("67", "68")
    assert covered("cr", lyon) == ("69",)


def test_corsica_s_assembly_is_corsica_not_the_val_de_marne():
    # Its collectivity's code is 94, the Val-de-Marne's département's too.
    row = PERSON | {
        "Code du département": "",
        "Code de la collectivité à statut particulier": "94",
    }
    assert covered("ma", row) == ("2A", "2B")


def test_mandates_with_no_place_in_france_are_everywhere():
    abroad = PERSON | {
        "Code du département": "ZZ",
        "Code de la collectivité à statut particulier": "",
    }
    assert covered("dep", abroad) is None
    assert covered("rpe", PERSON) is None
    assert covered("afe", PERSON | {"Code de la circ. AFE": "1"}) is None
