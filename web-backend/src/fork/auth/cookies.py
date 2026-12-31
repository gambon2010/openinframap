"""Fork: the cookies a request carries."""

from collections.abc import Mapping
from typing import Any

from starlette.requests import cookie_parser


def cookie(scope: Mapping[str, Any], name: str) -> str | None:
    """A cookie of the request (an ASGI scope). Not read by Python's SimpleCookie: it stops at the
    first one it finds odd, and a browser sends those of every app on this computer."""
    for key, value in scope.get("headers", []):
        if key == b"cookie":
            jar = cookie_parser(value.decode("latin-1"))
            if name in jar:
                return jar[name]
    return None
