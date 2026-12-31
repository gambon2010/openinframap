"""Reading the warehouses' documents (scripts/depot_documents.py)."""

import depot_documents
import netsafe
import pytest

DOCUMENT = depot_documents.Document(
    url="https://www.georisques.gouv.fr/document/1", date="2026-01-01", kind="", name=""
)


@pytest.fixture
def answered(monkeypatch):
    """Sets what Géorisques answers."""
    monkeypatch.setattr(depot_documents, "PAUSE", 0)

    def answer(content):
        monkeypatch.setattr(netsafe, "fetch", lambda *_, **__: content)

    return answer


@pytest.mark.parametrize(
    "page", [b"<!DOCTYPE html>\n<html lang='fr'>", b"\n <html><head>"]
)
def test_a_maintenance_page_stops_the_run(answered, page):
    answered(page)
    with pytest.raises(netsafe.ServerStopped):
        depot_documents.read_document(DOCUMENT)


def test_a_document_géorisques_has_lost_says_nothing(answered):
    answered(None)
    read = depot_documents.read_document(DOCUMENT)
    assert (read.read_by, read.text) == ("nothing", "")
