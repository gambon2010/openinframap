"""company.py: a company's officers as its card lists them."""

import datetime

from src.fork.company import officer


def mandate(**more) -> dict:
    return {
        "role": "30",
        "role_label": "Gérant",
        "since": None,
        "last_name": None,
        "used_name": None,
        "first_names": None,
        "born": None,
        "person": None,
        "companies": None,
        "officer_siren": None,
        "officer_name": None,
        **more,
    }


def test_a_person_their_name_role_birth_and_since():
    row = mandate(
        last_name="BOEHLER",
        first_names="PAUL",
        born="1958-03",
        since=datetime.date(2012, 5, 1),
        person=-7,
        companies=3,
    )
    assert officer(row, None) == {
        "name": "Paul BOEHLER",
        "role": "Gérant",
        "role_code": "30",
        "since": "2012-05-01",
        "born": "1958-03",
        "person": "-7",
        "companies": 3,
        "head_office": None,
    }


def test_a_company_its_name_and_its_head_office_to_open():
    head_office = {"kind": "company", "name": "HOLDING B"}
    row = mandate(role="73", role_label=None, officer_siren=330153511, officer_name="HOLDING B SAS")
    found = officer(row, head_office)
    assert (found["name"], found["role"], found["head_office"]) == ("HOLDING B SAS", None, head_office)
    assert found["born"] is None


def test_a_foreign_company_its_name_alone():
    found = officer(mandate(officer_name="ACME LIMITED"), None)
    assert (found["name"], found["head_office"]) == ("ACME LIMITED", None)
