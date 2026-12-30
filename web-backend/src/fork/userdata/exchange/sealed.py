"""Fork: the messages between two linked computers, readable by the other one only and
known to come from this one (libsodium's Box, by PyNaCl), the same in a file and by the
network; the text two computers are linked by, and the code both show to compare. Pure."""

import base64
import hashlib
import json
import uuid
import zlib
from dataclasses import dataclass

from nacl.exceptions import CryptoError
from nacl.public import Box, PrivateKey, PublicKey
from starlette.exceptions import HTTPException

# Raised when an older app would misread the messages: it says so rather than guess.
FORMAT = 1
LINK_START = "openinframap-link:"
# More than any layer: a message that unfolds past it is broken.
LARGEST_BYTES = 500_000_000
CODE_DIGITS, CODE_GROUP = 24, 4


@dataclass(frozen=True)
class Envelope:
    """Who a message is from and for, in clear before it."""

    sender: uuid.UUID
    receiver: uuid.UUID
    box: bytes


def seal(message: dict, sender: uuid.UUID, receiver: uuid.UUID, box: Box) -> bytes:
    outside = json.dumps({"openinframap": FORMAT, "from": str(sender), "to": str(receiver)})
    inside = {**message, "from": str(sender), "to": str(receiver)}
    return outside.encode() + b"\n" + box.encrypt(zlib.compress(json.dumps(inside).encode()))


def read_envelope(data: bytes) -> Envelope:
    outside, _, box = data.partition(b"\n")
    try:
        told = json.loads(outside)
        made_with, sender, receiver = told["openinframap"], uuid.UUID(told["from"]), uuid.UUID(told["to"])
    except (ValueError, KeyError, TypeError, AttributeError):
        raise HTTPException(400, "That isn't a file of layers from another computer")
    if made_with != FORMAT:
        raise HTTPException(
            400, "It was made with another version of the app: update the older of the two computers"
        )
    return Envelope(sender, receiver, box)


def unseal(envelope: Envelope, box: Box) -> dict:
    """The message; refused when it isn't from who it says, or was changed on the way."""
    try:
        unfolded = zlib.decompressobj().decompress(box.decrypt(envelope.box), LARGEST_BYTES)
        message = json.loads(unfolded)
    except (CryptoError, zlib.error, ValueError):
        raise HTTPException(400, "It's damaged, or isn't from the computer it says")
    if (message["from"], message["to"]) != (str(envelope.sender), str(envelope.receiver)):
        raise HTTPException(400, "It's damaged, or isn't from the computer it says")
    return message


@dataclass(frozen=True)
class LinkText:
    """What a computer says of itself to be linked."""

    id: uuid.UUID
    name: str
    address: str
    public_key: bytes


def link_text(me: LinkText) -> str:
    key = base64.b64encode(me.public_key).decode()
    told = json.dumps({"id": str(me.id), "name": me.name, "address": me.address, "key": key})
    return LINK_START + base64.urlsafe_b64encode(told.encode()).decode()


def read_link_text(text: str) -> LinkText:
    start, _, coded = "".join(text.split()).partition(":")
    try:
        if f"{start}:" != LINK_START:
            raise ValueError("another text")
        told = json.loads(base64.urlsafe_b64decode(coded))
        key = bytes(PublicKey(base64.b64decode(told["key"])))
        return LinkText(uuid.UUID(told["id"]), str(told["name"]), str(told["address"]), key)
    except (ValueError, KeyError, TypeError, CryptoError):
        raise HTTPException(400, "That isn't another computer's link text, or a part of it is missing")


def compared_code(one: bytes, other: bytes) -> str:
    """What both computers show of the two keys: a text swapped on its way for someone
    else's gives another code. Slow to work out on purpose (scrypt), so nobody finds a key
    that gives the same."""
    keys = b"".join(sorted([one, other]))
    digest = hashlib.scrypt(keys, salt=LINK_START.encode(), n=2**14, r=8, p=1)
    digits = str(int.from_bytes(digest) % 10**CODE_DIGITS).zfill(CODE_DIGITS)
    return " ".join(digits[at : at + CODE_GROUP] for at in range(0, CODE_DIGITS, CODE_GROUP))


def box_with(mine: PrivateKey, theirs: bytes) -> Box:
    return Box(mine, PublicKey(theirs))
