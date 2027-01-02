"""Fork: a vector tile's layers, taken apart without decoding them.

A vector tile (Mapbox Vector Tile, protobuf) is a list of layers, each a field of
its own: field 3, "length-delimited". Reading a layer's name means reading only
its first fields, so a tile's layers can be listed, kept or dropped in a few
microseconds, without decoding any geometry. The backend drops the background
map's roads where its companion has its own (background/__init__.py); the
zoomed out build decodes only the layers it needs (zoomed_out.py), and adds features
to a layer without touching those it has (neighbours.py).
"""

from __future__ import annotations

LAYER_FIELD = 3  # Tile.layers
NAME_FIELD = 1  # Layer.name
FEATURE_FIELD = 2  # Layer.features
KEYS_FIELD = 3  # Layer.keys
VALUES_FIELD = 4  # Layer.values
TAGS_FIELD = 2  # Feature.tags: a key's place, a value's place, and so on
LENGTH_DELIMITED = 2


def _varint(data: bytes, at: int) -> tuple[int, int]:
    """The varint at `at`, and where the next field starts."""
    value = shift = 0
    while True:
        byte = data[at]
        at += 1
        value |= (byte & 0x7F) << shift
        if not byte & 0x80:
            return value, at
        shift += 7


def _skip(data: bytes, at: int, wire_type: int) -> int:
    """Where the field after one of this wire type starts."""
    if wire_type == 0:
        return _varint(data, at)[1]
    if wire_type == 1:
        return at + 8
    if wire_type == LENGTH_DELIMITED:
        length, at = _varint(data, at)
        return at + length
    if wire_type == 5:
        return at + 4
    raise ValueError(f"Unknown protobuf wire type {wire_type}")


def _layer_name(layer: bytes) -> str:
    at = 0
    while at < len(layer):
        key, at = _varint(layer, at)
        if key >> 3 == NAME_FIELD and key & 7 == LENGTH_DELIMITED:
            length, at = _varint(layer, at)
            return layer[at : at + length].decode()
        at = _skip(layer, at, key & 7)
    return ""


def layers(tile: bytes) -> list[tuple[str, bytes]]:
    """A tile's layers, in order: (name, the layer's field as it is in the tile)."""
    found = []
    at = 0
    while at < len(tile):
        start = at
        key, at = _varint(tile, at)
        end = _skip(tile, at, key & 7)
        if key >> 3 == LAYER_FIELD and key & 7 == LENGTH_DELIMITED:
            _, body = _varint(tile, at)
            found.append((_layer_name(tile[body:end]), tile[start:end]))
        at = end
    return found


def names(tile: bytes) -> set[str]:
    """Its layers' names."""
    return {name for name, _ in layers(tile)}


def keep(tile: bytes, names: set[str]) -> bytes:
    """The tile with only these layers."""
    return b"".join(field for name, field in layers(tile) if name in names)


def drop(tile: bytes, names: set[str]) -> bytes:
    """The tile without these layers."""
    return b"".join(field for name, field in layers(tile) if name not in names)


def _as_varint(value: int) -> bytes:
    out = bytearray()
    while value > 0x7F:
        out.append(value & 0x7F | 0x80)
        value >>= 7
    out.append(value)
    return bytes(out)


def _delimited(number: int, body: bytes) -> bytes:
    """A length-delimited field."""
    return _as_varint(number << 3 | LENGTH_DELIMITED) + _as_varint(len(body)) + body


def _fields(message: bytes) -> list[tuple[int, int, bytes]]:
    """A message's fields: (number, where its body starts in the field, the field)."""
    found = []
    at = 0
    while at < len(message):
        start = at
        key, at = _varint(message, at)
        end = _skip(message, at, key & 7)
        body = _varint(message, at)[1] if key & 7 == LENGTH_DELIMITED else at
        found.append((key >> 3, body - start, message[start:end]))
        at = end
    return found


def _renumbered(feature: bytes, keys: int, values: int) -> bytes:
    """A feature whose keys and values come after this many others."""
    out = b""
    for number, body, field in _fields(feature):
        if number != TAGS_FIELD:
            out += field
            continue
        tags = b""
        at, is_key = body, True
        while at < len(field):
            place, at = _varint(field, at)
            tags += _as_varint(place + (keys if is_key else values))
            is_key = not is_key
        out += _delimited(TAGS_FIELD, tags)
    return out


def merged(layer: bytes, more: bytes) -> bytes:
    """Two layers of the same name and extent as one, each a layer's field as layers()
    gives it: the first's features as they are, then the second's. (A tile can't have
    two layers of one name: the browser keeps only the last.)"""
    if not layer:
        return more
    _, start, field = _fields(layer)[0]
    body = field[start:]
    numbers = [number for number, _, _ in _fields(body)]
    keys, values = numbers.count(KEYS_FIELD), numbers.count(VALUES_FIELD)
    _, start, field = _fields(more)[0]
    for number, at, inner in _fields(field[start:]):
        if number == FEATURE_FIELD:
            body += _delimited(FEATURE_FIELD, _renumbered(inner[at:], keys, values))
        elif number in (KEYS_FIELD, VALUES_FIELD):
            body += inner
    return _delimited(LAYER_FIELD, body)
