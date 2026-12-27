"""Fork: France's companies (INSEE's SIRENE) filtered, everything found drawn on the map
and listed (the frontend's modules/directory; docs/plans/companies-and-people.md).

    /directory/found?<filters>                     how many, where they are, the départements
        with the most
    /directory/tiles/{z}/{x}/{y}.mvt?<filters>     what's found there, near ones grouped
    /directory/page?<filters>&sort=&page=&size=    a page of the list
    /directory/file?<filters>                      all of it, a CSV file
    /directory/areas?query=                        the places a search can be kept to
    /directory/choices                             the activities and legal forms to pick from

A search is its filters (filters.py), run once in the database (query.py) and kept in
memory as arrays (found.py), from which its tiles (tiles.py) and pages (pages.py) come.
"""

from .routes import routes

__all__ = ["routes"]
