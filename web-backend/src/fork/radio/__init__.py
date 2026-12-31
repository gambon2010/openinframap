"""Fork: how far a radio is heard, by the terrain, the trees and the buildings
(docs/plans/signal-propagation.md).

    GET /radio/reach?lon=&lat=&frequency=&power=&gain=&weakest=&antenna=&listener=
                    [&trees=&buildings=]       where it's heard, or how far the computing is
    GET /radio/reach/{key}.png                 its picture, to lay on the map
"""

from .routes import routes

__all__ = ["routes"]
