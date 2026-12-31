"""Fork: how far a radio is heard, by the terrain, the trees and the buildings
(docs/plans/archive/signal-propagation.md).

    GET /radio/reach?lon=&lat=&frequency=&power=&gain=&weakest=&antenna=&listener=
        [&trees=&buildings=[&reflections=1]]  where it's heard, or how far the computing is
    GET /radio/reach/{key}.png                 its picture, to lay on the map
    GET /radio/reach/{key}/reflected?lon=&lat= the building by way of which it's heard there
    GET /radio/link?(as reach)&to_lon=&to_lat= the signal at another point
"""

from .routes import routes

__all__ = ["routes"]
