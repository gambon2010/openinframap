"""The sentences picked out of the warehouses' documents (scripts/depot_sentences.py)."""

import pytest
from depot_sentences import LONGEST, how_telling, shortened, telling_sentences

TENANT = "L'entrepôt comprend 10 cellules et l'unique locataire est CULTURA."
GOODS = "Le site est dédié au stockage de meubles, de matelas et d'électroménager."
CLAUSE = "Entrepôts, à l'exception du stockage de produits alimentaires et de textiles."


@pytest.mark.parametrize("sentence", [TENANT, GOODS])
def test_a_tenant_or_goods_named_is_telling(sentence):
    assert how_telling(sentence) >= 3


@pytest.mark.parametrize(
    "sentence",
    [CLAUSE, "Les issues sont maintenues dégagées.", "Le locataire vide les cuves."],
)
def test_a_rule_or_nobody_named_is_not(sentence):
    assert how_telling(sentence) == 0


def test_the_newest_document_that_says_it_and_once():
    found = telling_sentences(
        [
            {"date": "2025-03-04", "url": "new", "text": f"Contexte général. {TENANT} {CLAUSE}"},
            {"date": "2020-01-01", "url": "old", "text": TENANT},
        ]
    )  # fmt: skip
    assert [(sentence.text, sentence.date, sentence.url) for sentence in found] == [
        (TENANT, "2025-03-04", "new")
    ]


def test_a_long_sentence_is_cut_around_what_it_says():
    cut = shortened("x " * 300 + "le locataire est CULTURA" + " y" * 300)
    assert len(cut) <= LONGEST and "locataire est CULTURA" in cut
