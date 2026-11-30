# tippecanoe (Felt's, BSD), used by scripts/extradata/agence_ore_tiles.py to make
# Agence ORE's lines and gas pipes into a tile file (data/map/offline-maps/
# fr-agence-ore.pmtiles). Built from a pinned release.
FROM debian:bookworm-slim AS build
ARG TIPPECANOE_VERSION=2.79.0
RUN apt-get update \
    && apt-get install -y --no-install-recommends build-essential ca-certificates git \
       libsqlite3-dev zlib1g-dev \
    && git clone --depth 1 --branch "$TIPPECANOE_VERSION" https://github.com/felt/tippecanoe /tippecanoe \
    && make -C /tippecanoe -j"$(nproc)" tippecanoe tile-join

FROM debian:bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends libsqlite3-0 zlib1g \
    && rm -rf /var/lib/apt/lists/*
COPY --from=build /tippecanoe/tippecanoe /tippecanoe/tile-join /usr/local/bin/
ENTRYPOINT ["tippecanoe"]
