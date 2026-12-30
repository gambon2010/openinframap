"""Fork: satellite images of chosen places, by date (docs/plans/archive/satellite-dates.md):
Sentinel-2's, more recent than the map's imagery and beside it, never instead. Kept as
files (store.py), the places in the database (places.py).

    GET    /satellite-dates/places                    the places, their days, what's downloading
    POST   /satellite-dates/places                    {name, area, days}: a place, its days downloaded
    PATCH  /satellite-dates/places/{id}               {name}
    DELETE /satellite-dates/places/{id}               the place and its images
    POST   /satellite-dates/places/{id}/days          {days}: these too, or those left to download
    DELETE /satellite-dates/places/{id}/days/{day}    a day's images
    DELETE /satellite-dates/places/{id}/download      stop downloading
    GET    /satellite-dates/passes?area=&first=&last= the days with an image, the latest first
    GET    /satellite-dates/looks/{area}/{day}        how clear that day is over the area
    GET    /satellite-dates/looks/{area}/{day}.webp   its small picture, once looked at
    GET    /satellite-dates/squares/{x}/{y}/{day}.webp
"""

from .routes import routes

__all__ = ["routes"]
