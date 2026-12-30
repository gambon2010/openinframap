#!/usr/bin/env python3
"""
Fork: what the warehouses' public documents (scripts/depot_documents.py) say of their use:
the sentences that name who is there or which goods, a few per site, the most telling
first, to read by hand (docs/plans/archive/depots.md, step 3). A program can't answer from them: a
standard clause ("à l'exclusion des produits alimentaires") looks like an answer.

    uv run --project scripts scripts/depot_sentences.py AIOT [AIOT...]

Each sentence has its number, which names it when writing down what was found.
"""

from __future__ import annotations

import argparse
import gzip
import json
import re
from collections.abc import Iterable
from dataclasses import dataclass

from depot_documents import file_of

SENTENCES_PER_SITE = 5
# Two sentences with this share of their words in common say the same.
SAME_WORDS = 0.6
# Longer, a sentence is cut around what it says (characters).
LONGEST = 230
SHORTEST = 30

# Who is there.
WHO = re.compile(
    r"\b(?:(?:sous-|co-)?locataires?|louée?s? (?:par|à|au)|occupée?s? par|occupants?"
    r"|pour le compte d|(?:son|ses|leurs?|principa(?:l|ux)|unique|seul) clients?"
    r"|base logistique|magasins? (?:du|de l|pour)|enseignes?\b"
    r"|preneurs?|utilisateurs?|mis(?:e|es)? à disposition d|exploitant.{0,60}? au (?:profit|bénéfice) d)",
    re.IGNORECASE,
)
# Which goods.
GOODS = re.compile(
    r"\b(?:alimentaires?|surgelés?|produits frais|fruits|légumes|viandes?|vins?|spiritueux"
    r"|boissons?|bières?|épicerie|supermarchés?|hypermarchés?|grande distribution|médicaments?"
    r"|pharmaceutiques?|dispositifs médicaux|cosmétiques?|parfum\w*|phyto\w+|engrais|semences?"
    r"|céréales|animalerie|croquettes|textiles?|vêtements?|chaussures?|prêt-à-porter|meubles?"
    r"|mobilier|décoration|matériaux de construction|carrelages?|bricolage|outillage|jardin\w*"
    r"|pneus?|pneumatiques|automobiles?|véhicules neufs|pièces (?:détachées|de rechange)"
    r"|électroménagers?|matériels? (?:électroniques?|informatiques?|électriques?)|téléphones"
    r"|téléphonie|luminaires|jouets?|jeux|livres"
    r"|papeterie|fournitures de bureau|colis|messagerie|e-commerce|produits d['’](?:hygiène|entretien)|détergents?"
    r"|peintures?|emballages vides|articles de sport|vaisselle"
    r"|puériculture|bagagerie|linge|matelas|tabac)\b",
    re.IGNORECASE,
)
# What a depot does, beside its goods.
DOES = re.compile(
    r"\b(?:stock\w+|entrepos\w+|distribu\w+|logistique|plate-?forme|spécialisée?|négoce|activité"
    r"|marchandises|produits (?:finis|stockés)|prépar\w+)\b",
    re.IGNORECASE,
)
# What it was made or is used for.
PURPOSE = re.compile(
    r"\b(?:destinée?s?|dédiée?s?|réservée?s?) (?:à|au|aux) (?:l['’]|la |le )?"
    r"(?:stock|entrepos|distrib|logisti|produits)",
    re.IGNORECASE,
)
# The words of the rules every warehouse is given, which name goods it may not have.
STANDARD_CLAUSE = re.compile(
    r"à l['’]exc(?:eption|lusion)|établissements? recevant|rubriques?\s*(?:n°\s*)?\d"
    r"|sont interdit|est interdit|ne sont pas (?:admis|stock)|ne (?:peut|doit|doivent|peuvent)"
    r"|arrêté ministériel|code de l['’]environnement|incompatib|susceptibles? d"
    r"|locaux (?:occupés|habités)|occupés? par des tiers|piles ou batteries|télérecours"
    r"|téléservice|disconn|distribution alimentaire\b.{0,12}\)|gaz polluants|mobilier urbain"
    r"|grillages?|bio-déchets|jardins? d|déchets|mentions? de danger|incendie de|poteaux?"
    r"|siège social|caoutchouc|consommables|surface (?:occupée|concernée)|notifié|réhabilitation"
    r"|affiché|partie d['’]un entrepôt|emplacements destinés|coupe-feu 2|mesures de prévention"
    r"|bon état de propreté|d['’]engrais solides|dans le mois qui|gaz inflammable"
    r"|jour de la semaine|eaux (?:usées|pluviales|vannes)|régime de|matières premières",
    re.IGNORECASE,
)
STAND_ALONE_NAME = re.compile(r"\b[A-ZÉÈ][A-ZÉÈ&'-]{3,}\b")
END = re.compile(r"(?<=[.;•:])\s+(?=[A-ZÉÈÀ•\-«])|\s[•]\s|\s-\s(?=[A-ZÉÈÀ])")


@dataclass(frozen=True)
class Sentence:
    """A sentence and the document it's from."""

    text: str
    date: str
    url: str
    score: int


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("sites", nargs="+", type=int, metavar="AIOT")
    for site in parser.parse_args().sites:
        print(f"## {site}")
        for number, sentence in enumerate(telling_sentences(documents(site)), 1):
            print(f"{number}. [{sentence.date}] {sentence.text}")


def documents(site: int) -> list[dict[str, str]]:
    """A site's documents, the newest first; none when it hasn't been read yet."""
    path = file_of(f"{site:010d}")
    return json.loads(gzip.decompress(path.read_bytes())) if path.exists() else []


def telling_sentences(site_documents: Iterable[dict[str, str]]) -> list[Sentence]:
    """The sentences that say the most, each once: of the documents, the newest first, the
    first to say it."""
    found = [
        Sentence(shortened(text), document["date"], document["url"], how_telling(text))
        for document in site_documents
        for text in sentences(document["text"])
    ]
    telling = [sentence for sentence in found if sentence.score > 0]
    best: list[Sentence] = []
    for sentence in sorted(telling, key=lambda s: -s.score):
        if not any(say_the_same(sentence, other) for other in best):
            best.append(sentence)
        if len(best) == SENTENCES_PER_SITE:
            break
    return best


def sentences(text: str) -> list[str]:
    return [s.strip() for s in END.split(re.sub(r"\s+", " ", text)) if len(s) >= SHORTEST]  # fmt: skip


def how_telling(sentence: str) -> int:
    """How much a sentence says of who is there and of the goods: 0, nothing."""
    who, goods = WHO.search(sentence), GOODS.findall(sentence)
    if STANDARD_CLAUSE.search(sentence):
        return 0
    tenant_named = who and STAND_ALONE_NAME.search(sentence)
    kinds = len({word.lower() for word in goods})
    said = (3 if tenant_named else 0) + min(kinds, 3)
    said += 2 if goods and DOES.search(sentence) else 0
    said += 2 if PURPOSE.search(sentence) else 0
    return said if said > 1 else 0


def shortened(sentence: str) -> str:
    """At most LONGEST characters of a sentence, whole words around what it says."""
    if len(sentence) <= LONGEST:
        return sentence
    says = WHO.search(sentence) or GOODS.search(sentence)
    middle = says.start() if says else 0
    start = max(0, min(middle - LONGEST // 3, len(sentence) - LONGEST))
    words = sentence[start : start + LONGEST].split(" ")
    return " ".join(words[1 if start else 0 : -1])


def say_the_same(one: Sentence, other: Sentence) -> bool:
    """Whether a sentence is another's, repeated from a document to the next."""
    words, others = (set(re.findall(r"\w{4,}", s.text.lower())) for s in (one, other))
    return len(words & others) >= SAME_WORDS * max(1, min(len(words), len(others)))


if __name__ == "__main__":
    main()
