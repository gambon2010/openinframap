"""
Fork: "My layers" storage (schema: userdata.sql; frontend:
web/src/fork/modules/userlayers/).

The browser sends each change as it's finished, or several at once from a draft (POST
/userdata/save); each is applied and logged with its state before and after, so
the history can be played back (GET /userdata/history). Also situations (named
points in that history) and images people put on the map.

- schema.py: the userdata schema, made on first use
- users.py: who is asking (one place for login and access control, later)
- changes.py: applying and logging changes (no HTTP)
- installation.py: which installation this is, for the changes made here
- merge.py: merging two installations' changes
- exchange/: layers between computers without a central server
- layers.py: the layers, saving changes and the history
- news.py: only what changed since the last change a page has
- situations.py, images.py
- access.py: who may see and change which layer; sharing.py: sharing a layer
- events.py: live updates (Server-Sent Events); bell.py: tells them at once
- presence.py: who else is there, what they've selected, where they point
- settings.py: personal settings
"""

from starlette.routing import Route

from . import events, images, layers, news, presence, settings, sharing, situations
from .exchange import computers, network, to_check

routes = [
    Route("/userdata", endpoint=layers.everything),
    Route("/userdata/save", endpoint=layers.save, methods=["POST"]),
    Route("/userdata/changes", endpoint=news.changes),
    Route("/userdata/history", endpoint=layers.history),
    Route("/userdata/events", endpoint=events.events),
    Route("/userdata/settings/{key}", endpoint=settings.setting, methods=["GET", "PUT"]),
    Route("/userdata/situations", endpoint=situations.situations, methods=["GET", "POST"]),
    Route("/userdata/situations/{situation_id}", endpoint=situations.change_situation, methods=["PATCH"]),
    Route("/userdata/images", endpoint=images.add_image, methods=["POST"]),
    Route("/userdata/images/{image_id}", endpoint=images.get_image),
    Route("/userdata/layers/{layer_id}/access", endpoint=sharing.layer_access, methods=["GET", "PUT"]),
    *presence.routes,
    *computers.routes,
    *to_check.routes,
    *network.routes,
]
