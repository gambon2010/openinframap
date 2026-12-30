"""The messages between two linked computers, and the text they're linked by
(userdata/exchange/sealed.py)."""

import uuid

import pytest
from nacl.public import PrivateKey
from starlette.exceptions import HTTPException

from src.fork.userdata.exchange.sealed import (
    LinkText,
    box_with,
    compared_code,
    link_text,
    read_envelope,
    read_link_text,
    seal,
    unseal,
)

ANN, BOB, EVE = PrivateKey.generate(), PrivateKey.generate(), PrivateKey.generate()
ANNS, BOBS = uuid.uuid4(), uuid.uuid4()


def public(key: PrivateKey) -> bytes:
    return bytes(key.public_key)


def test_only_who_its_for_reads_it_and_knows_who_its_from():
    sealed = seal({"changes": ["secret"]}, ANNS, BOBS, box_with(ANN, public(BOB)))
    assert b"secret" not in sealed
    envelope = read_envelope(sealed)
    assert (envelope.sender, envelope.receiver) == (ANNS, BOBS)
    assert unseal(envelope, box_with(BOB, public(ANN)))["changes"] == ["secret"]
    for wrong in (box_with(EVE, public(ANN)), box_with(BOB, public(EVE))):
        with pytest.raises(HTTPException):
            unseal(envelope, wrong)


def test_a_message_changed_on_the_way_is_refused():
    box = box_with(ANN, public(BOB))
    sealed = seal({}, ANNS, BOBS, box)
    damaged = sealed[:-1] + bytes([sealed[-1] ^ 1])
    # The same box, said to be from someone else's computer.
    passed_off = sealed.replace(str(ANNS).encode(), str(uuid.uuid4()).encode(), 1)
    for wrong in (damaged, passed_off, sealed[:-40]):
        with pytest.raises(HTTPException):
            unseal(read_envelope(wrong), box_with(BOB, public(ANN)))


@pytest.mark.parametrize(
    ("data", "said"),
    [
        (b"", "isn't a file"),
        (b"{}\n", "isn't a file"),
        (b'{"openinframap": 2, "from": "%s", "to": "%s"}\n', "another version"),
    ],
)
def test_what_isnt_a_message_or_is_another_versions_says_so(data, said):
    data = data.replace(b"%s", str(ANNS).encode())
    with pytest.raises(HTTPException) as refused:
        read_envelope(data)
    assert said in refused.value.detail


def test_the_link_text_goes_and_comes_even_cut_in_lines():
    me = LinkText(ANNS, "Laptop é", "https://10.0.0.2:8800", public(ANN))
    text = link_text(me)
    assert read_link_text(f" {text[:30]}\n{text[30:]} ") == me
    for wrong in ("", "hello", text[:-9], text.replace("link:", "list:")):
        with pytest.raises(HTTPException):
            read_link_text(wrong)


def test_both_show_the_same_code_and_another_key_gives_another():
    code = compared_code(public(ANN), public(BOB))
    assert code == compared_code(public(BOB), public(ANN)) != compared_code(public(ANN), public(EVE))
    assert [len(group) for group in code.split()] == [4] * 6
