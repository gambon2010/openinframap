"""
Fork: downloads that survive a lost connection, for every Python script that
downloads (satellite imagery, extra data, the Wikidata cache). The shell scripts
do the same with `download` / `safely` (scripts/lib/net.sh), with the same settings.

    safely(call, url)       call() until it works (call: one request, or one
                            whole download that can be run again)
    checked(response)       an httpx response, its HTTP error raised (inside call)
    fetch(url)              a URL's bytes (standard library), through safely()
    fetch_file(url, path)   a big file to path, resumed where it stopped (HTTP Range),
                            at most a RateLimit's speed if given
    fetch_ftp_file(url, path, login)  the same from an FTP server with a login
                            (INPI's register), resumed with FTP's REST;
                            list_ftp_folder(url, login) its folder's file names
    run_until_connected(main)  main(), exiting with CONNECTION_LOST (75) and a short
                            message instead of a traceback when the connection is lost
                            (SERVER_STOPPED, 76: only that server stopped answering)

When a request fails (no network, the server hanging up, a timeout, 429, 5xx):

1. it's tried again `retries` times, `pause` × 1, 2, 3... seconds apart;
2. still failing, and the server answers: a busy server dropping requests, or this
   request failing. Rest (NET_CHECK_EVERY × 2 s) and try again, up to ROUNDS_UP
   times, then raise the error, as without this module;
3. the server doesn't answer: the connection is down. Wait for it, checking every
   NET_CHECK_EVERY seconds for up to NET_WAIT_SECONDS (15 min), then try again.
   It doesn't come back: ConnectionLost (what's downloaded stays; the scripts go
   on where they stopped when run again);
4. but if the rest of the internet answers (INTERNET_PROBES) while that server
   doesn't, for NET_SERVER_GRACE seconds (2 min), it's that server that has stopped
   answering this computer (an anti-bot firewall after too many requests, or the
   server down): ServerStopped at once, not 15 min of waiting for a connection
   that works (exit status SERVER_STOPPED).

Its own retries rather than urllib3's Retry: these wrap any call (Docker runs too),
not only HTTP requests, and wait for a lost connection to come back. httpx's errors are
recognised by their class names, without importing httpx.
"""

from __future__ import annotations

import ftplib
import http.client
import os
import socket
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable, Collection
from pathlib import Path
from typing import TypeVar

T = TypeVar("T")

# Who is asking, for every download (servers want to know; Wikimedia's policy
# asks for a contact address: update it if you fork).
USER_AGENT = (
    "OpenInfraMap-local/1.0 (offline map setup, one operator, no mass scraping; "
    "https://github.com/gambon2010/openinframap)"
)

# For the sites that don't ask who is calling.
GENERIC_USER_AGENT = "offline-map-setup/1.0"

# The same settings as scripts/lib/net.sh (which exports them).
WAIT_LIMIT = float(os.environ.get("NET_WAIT_SECONDS", "900"))
WAIT_STEP = float(os.environ.get("NET_CHECK_EVERY", "15"))
RETRIES = 4
# Rounds of retries while the server answers, before giving up on the request.
ROUNDS_UP = 3

# The exit status when the connection is lost (EX_TEMPFAIL); the shell scripts
# stop the remaining downloads and say to run again.
CONNECTION_LOST = 75
# The exit status when one server stops answering while the internet works.
SERVER_STOPPED = 76
# How long a server may not answer, the internet working, before ServerStopped.
SERVER_GRACE = float(os.environ.get("NET_SERVER_GRACE", "120"))
# Servers that tell whether the internet works (any one answering is enough).
INTERNET_PROBES = (
    "https://www.google.com/",
    "https://www.wikipedia.org/",
    "https://one.one.one.one/",
)

# Server answers worth trying again: too many requests, the server's own trouble.
TRY_AGAIN = (408, 429, 500, 502, 503, 504)

# Answers that mean "nothing here": fetch() returns None for them.
MISSING = (400, 404)


class ConnectionLost(Exception):
    """The connection didn't come back in time: stop, keeping what's downloaded."""


class ServerStopped(ConnectionLost):
    """One server stopped answering this computer while the internet works (its
    anti-bot firewall, most likely): stop, keeping what's downloaded."""

    def __init__(self, host: str):
        super().__init__(host)
        self.host = host


# --- What went wrong --------------------------------------------------------------


def http_status(error: BaseException) -> int | None:
    """The HTTP status of an error answer (urllib's or httpx's), else None."""
    if isinstance(error, urllib.error.HTTPError):
        return error.code
    response = getattr(error, "response", None)  # httpx.HTTPStatusError
    return getattr(response, "status_code", None)


def worth_retrying(error: BaseException) -> bool:
    """A failure that may go away: the network, a timeout, the server's trouble."""
    status = http_status(error)
    if status is not None:
        return status in TRY_AGAIN
    if isinstance(error, (OSError, http.client.HTTPException)):
        return True  # URLError, TimeoutError, RemoteDisconnected, ConnectionReset...
    # FTP: a 4xx answer (the server busy, too many users) or the connection closed
    # (ftplib's EOFError); a 5xx (a wrong login, no such file) won't go away.
    if isinstance(error, (ftplib.error_temp, EOFError)):
        return True
    # httpx: its network errors (ConnectError, ReadTimeout, RemoteProtocolError...)
    # all derive from TransportError.
    return any(c.__name__ == "TransportError" for c in type(error).__mro__)


# --- The connection ---------------------------------------------------------------


def say(message: str) -> None:
    """A message on its own line (a progress counter may be rewriting its line)."""
    print(f"\n  {message}", file=sys.stderr, flush=True)


def host_of(url: str) -> str:
    return urllib.parse.urlsplit(url).netloc or url


def reachable(url: str) -> bool:
    """Whether the server answers at all (any answer, even an error, will do)."""
    parts = urllib.parse.urlsplit(url)
    if parts.scheme == "ftp":
        return ftp_server_answers(parts.hostname or "", parts.port or ftplib.FTP_PORT)
    request = urllib.request.Request(
        f"{parts.scheme}://{parts.netloc}/",
        method="HEAD",
        headers={"User-Agent": USER_AGENT},
    )
    try:
        with urllib.request.urlopen(request, timeout=20):
            return True
    except urllib.error.HTTPError:
        return True
    except (OSError, http.client.HTTPException):
        return False


def ftp_server_answers(host: str, port: int) -> bool:
    """Whether an FTP server accepts a connection (urllib's HEAD has no FTP)."""
    try:
        with socket.create_connection((host, port), timeout=20):
            return True
    except OSError:
        return False


def internet_up() -> bool:
    """Whether the internet works: any of a few big sites answers."""
    return any(reachable(probe) for probe in INTERNET_PROBES)


class Connection:
    """Waiting for the connection, once for every thread: the first thread to find
    it down waits; the others wait for that thread, then go on (or stop) with it."""

    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.came_back = 0.0  # time.monotonic() of the last time it came back
        self.lost: ConnectionLost | None = None  # why everything stops, once it does

    def stop_if_lost(self) -> None:
        """Raise what stopped the downloads, if they have stopped (every thread)."""
        if self.lost:
            raise self.lost

    def wait(self, url: str, failed_at: float) -> None:
        with self.lock:
            self.stop_if_lost()
            if self.came_back > failed_at:
                return  # another thread already waited for it
            host = host_of(url)
            say(
                f"No answer from {host}: waiting for the connection "
                f"(up to {WAIT_LIMIT / 60:.0f} min)..."
            )
            deadline = time.monotonic() + WAIT_LIMIT
            # Since when the internet has worked while the server hasn't answered.
            only_server = time.monotonic() if internet_up() else None
            while time.monotonic() < deadline:
                if (
                    only_server is not None
                    and time.monotonic() - only_server >= SERVER_GRACE
                ):
                    self.lost = ServerStopped(host)
                    raise self.lost
                time.sleep(WAIT_STEP)
                if reachable(url):
                    say("Connection back: going on.")
                    self.came_back = time.monotonic()
                    return
                if not internet_up():
                    only_server = None
                elif only_server is None:
                    only_server = time.monotonic()
            self.lost = ConnectionLost()
            raise self.lost


connection = Connection()


# --- Downloading --------------------------------------------------------------------


def safely(
    call: Callable[[], T],
    url: str,
    retries: int = RETRIES,
    pause: float = 1.0,
    also_retry: tuple[type[BaseException], ...] = (),
    rounds_up: int = ROUNDS_UP,
    wait: bool = True,
    report: bool = False,
) -> T:
    """call(), again until it works (see the module's description). `url` is the
    server, to tell a lost connection from a failing request. also_retry: other
    errors that may be the network's (a Docker command reading URLs). rounds_up:
    rounds of retries while the server answers (0: give up then). wait=False: a
    lost connection raises the error instead of waiting (small requests made while
    the scripts ask their questions, which have a fallback). report: say each
    failed attempt (a few long downloads; not thousands of tiles)."""
    rounds = 0
    while True:
        connection.stop_if_lost()  # another thread gave up: stop at once
        started = time.monotonic()
        for attempt in range(1, retries + 1):
            try:
                return call()
            except Exception as error:
                if not (worth_retrying(error) or isinstance(error, also_retry)):
                    raise
                last = error
                if report:
                    print(
                        f"      attempt {attempt} failed ({str(error).splitlines()[0][:120]})",
                        flush=True,
                    )
            if attempt < retries:
                # Waits growing linearly (pause, 2 × pause...), gentler than urllib3's
                # Retry (backoff_factor × 2^attempt): the rounds below rest longer
                # when a server stays busy.
                time.sleep(pause * attempt)
        if reachable(url):
            # The server answers: not the connection. A busy server: rest, try again.
            rounds += 1
            if rounds > rounds_up:
                raise last
            time.sleep(WAIT_STEP * 2)
            continue
        if not wait:
            raise last
        connection.wait(url, failed_at=started)


def fetch(
    url: str,
    timeout: float = 60,
    user_agent: str = USER_AGENT,
    missing: Collection[int] = MISSING,
) -> bytes | None:
    """A URL's bytes, or None if the server has nothing there (it answers one of
    `missing`)."""

    def get() -> bytes | None:
        request = urllib.request.Request(url, headers={"User-Agent": user_agent})
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                return response.read()
        except urllib.error.HTTPError as error:
            if error.code in missing:
                return None
            raise

    return safely(get, url)


class RateLimit:
    """At most `bytes_per_second`, for every download that shares it (threads
    included): each waits its turn after a read (take)."""

    def __init__(self, bytes_per_second: float):
        self.rate = bytes_per_second
        self.lock = threading.Lock()
        self.free_at = time.monotonic()  # when the bytes taken so far are paid for

    def take(self, n: int) -> None:
        with self.lock:
            now = time.monotonic()
            self.free_at = max(self.free_at, now) + n / self.rate
            wait = self.free_at - now - 1.0  # a second of slack: smooth, not jerky
        if wait > 0:
            time.sleep(wait)


def fetch_file(
    url: str,
    path: Path,
    timeout: float = 60,
    user_agent: str = USER_AGENT,
    progress: Callable[[int], None] | None = None,
    limit: RateLimit | None = None,
) -> None:
    """A big file saved to `path`, through path.part: a dropped download goes on
    from where it stopped (HTTP Range), here or when run again; `path` only appears
    once complete. A read stalled for `timeout` seconds counts as dropped.
    progress(n): n more bytes arrived. limit: a speed cap (shared, RateLimit)."""
    part = path.with_name(path.name + ".part")

    def get() -> None:
        have = part.stat().st_size if part.exists() else 0
        headers = {"User-Agent": user_agent}
        if have:
            headers["Range"] = f"bytes={have}-"
        request = urllib.request.Request(url, headers=headers)
        try:
            response = urllib.request.urlopen(request, timeout=timeout)
        except urllib.error.HTTPError as error:
            if error.code == 416 and have:  # nothing after what's there: complete
                return
            raise
        # 200 to a Range: the server sends it all again.
        with response, part.open("ab" if response.status == 206 else "wb") as out:
            while chunk := response.read(1 << 18):
                out.write(chunk)
                if progress:
                    progress(len(chunk))
                if limit:
                    limit.take(len(chunk))
            # A connection closed before the end reads as the end: say it isn't.
            if response.length:
                raise http.client.IncompleteRead(b"", response.length)

    if path.exists():
        return
    safely(get, url, rounds_up=10)
    part.replace(path)


def fetch_ftp_file(
    url: str, path: Path, login: tuple[str, str], timeout: float = 60
) -> None:
    """A big file on an FTP server ("ftp://host/name") saved to `path` as fetch_file
    does: through path.part, a dropped download going on from where it stopped (FTP's
    REST), `path` only appearing once complete. login: (user, password)."""
    parts = urllib.parse.urlsplit(url)
    part = path.with_name(path.name + ".part")

    def get() -> None:
        with ftplib.FTP(parts.hostname or "", timeout=timeout) as ftp:
            ftp.login(*login)
            ftp.voidcmd("TYPE I")  # SIZE and REST count bytes in binary mode only
            size = ftp.size(parts.path)
            have = part.stat().st_size if part.exists() else 0
            if size is not None and have >= size:
                return
            with part.open("ab") as out:
                ftp.retrbinary(
                    f"RETR {parts.path}", out.write, 1 << 18, rest=have or None
                )
            # A transfer cut without an error reads as the end: say it isn't.
            if size is not None and part.stat().st_size < size:
                raise EOFError(f"{part.stat().st_size} of {size} bytes")

    if path.exists():
        return
    safely(get, url, rounds_up=10, report=True)
    part.replace(path)


def list_ftp_folder(url: str, login: tuple[str, str]) -> list[str]:
    """The file names in an FTP server's folder ("ftp://host/")."""
    parts = urllib.parse.urlsplit(url)

    def names() -> list[str]:
        with ftplib.FTP(parts.hostname or "", timeout=60) as ftp:
            ftp.login(*login)
            return ftp.nlst(parts.path or "/")

    return safely(names, url)


def checked(response: T) -> T:
    """An httpx response, raising its HTTP error (for safely(): 5xx are retried)."""
    response.raise_for_status()  # type: ignore[attr-defined]
    return response


def run_until_connected(main: Callable[[], None]) -> None:
    """main(); a lost connection ends it with a short message and CONNECTION_LOST."""
    try:
        main()
    except ServerStopped as stopped:
        say(
            f"{stopped.host} has stopped answering this computer, though the internet "
            "works: most likely its protection against bots, after too many requests "
            "(or the server is down). What was downloaded is kept; try again in a few "
            "hours, with a smaller area."
        )
        sys.exit(SERVER_STOPPED)
    except ConnectionLost:
        say(
            f"The connection didn't come back in {WAIT_LIMIT / 60:.0f} min: stopped. "
            "What was downloaded is kept; run again to go on from there."
        )
        sys.exit(CONNECTION_LOST)
