# Fork: the radio losses' native library, compiled apart so the compiler stays out (docs/FORK_CHANGES.md)
FROM debian:trixie-slim AS radio
RUN apt-get update && apt-get install -y --no-install-recommends g++ git ca-certificates
COPY src/fork/radio/native /native
RUN bash /native/build.sh

FROM ghcr.io/astral-sh/uv:debian-slim
# Fork: the expat library the osmium package needs (docs/FORK_CHANGES.md)
RUN apt-get update && apt-get install -y --no-install-recommends libexpat1 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
# Fork: the packages before the code, so that a change of the code doesn't download them again
COPY pyproject.toml uv.lock /app/
RUN uv sync --no-dev --no-install-project
COPY . /app
COPY --from=radio /native/libradio-losses.so /app/src/fork/radio/native/
RUN uv sync --no-dev

EXPOSE 80
ENTRYPOINT ["uv", "run", "uvicorn", "src.main:app", "--host", "0.0.0.0", "--port", "80", "--proxy-headers", "--forwarded-allow-ips='*'"]
