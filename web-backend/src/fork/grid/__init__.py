"""
Fork: the power grid's lines and towers (schema/fork/grid.sql's network):

- line.py: where a clicked power line goes (GET /grid/line/<osm_id>);
- tower.py: a tower's numbers along its lines (GET /grid/tower/<osm_id>), and those
  lines whole (GET /grid/tower/<osm_id>/lines).
"""

from starlette.routing import Route

from .line import line
from .tower import tower, tower_lines

routes = [
    Route("/grid/line/{osm_id}", endpoint=line),
    Route("/grid/tower/{osm_id}", endpoint=tower),
    Route("/grid/tower/{osm_id}/lines", endpoint=tower_lines),
]
