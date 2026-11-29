# Protomaps' background map (github.com/protomaps/basemaps, tiles/: BSD-3-Clause,
# the code of Protomaps' own daily build), made with Planetiler from an area's
# OpenStreetMap extract: the same layers, fields and building ids as Protomaps' files.
# Used by scripts/offline_maps/basemap.py. Built from a pinned commit: 4.15.2, the
# version of the background maps downloaded before (their metadata says so), with the
# fork's buildings' numbers added (src/, basemap.patch).
FROM maven:3-eclipse-temurin-22-alpine AS build
ARG BASEMAPS_COMMIT=ca93fc06efbaff1c5f069d06edbe5de18839c1c8
RUN apk add --no-cache git \
    && git clone https://github.com/protomaps/basemaps /basemaps \
    && cd /basemaps && git checkout "$BASEMAPS_COMMIT"
WORKDIR /basemaps/tiles
RUN mvn -q dependency:go-offline
# The fork's addition (the buildings' numbers, src/) and its one-line hook in
# Basemap.java (basemap.patch); our tests run here, Protomaps' own are theirs.
COPY basemap.patch /basemaps/
RUN cd /basemaps && git apply basemap.patch
COPY src /basemaps/tiles/src
RUN mvn test -Dtest='org.openinframap.basemap.*Test' -Dsurefire.failIfNoSpecifiedTests=false \
    && mvn -q clean package -DskipTests

FROM eclipse-temurin:22-jre-alpine
COPY --from=build /basemaps/tiles/target/protomaps-basemap-HEAD-with-deps.jar /tiles/protomaps-basemap.jar
# The profile reads QRank and its font encoding from data/sources/ under where it
# runs: there, the downloads' folder (data/ is mounted at /w).
RUN mkdir -p /tiles/data && ln -s /w/downloads/basemap /tiles/data/sources
# Its working files (node locations, features: tens of GB for France, read at random):
# a Docker volume (docker-compose.override.yml), on Docker's disk, not data/'s hard
# disk where reading them at random crawled. Writable by the user it runs as.
RUN mkdir /work && chmod 1777 /work
WORKDIR /tiles
