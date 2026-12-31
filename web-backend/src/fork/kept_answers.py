"""Fork: how long a browser keeps an answer made from the map's data."""

from ..util import cache_for

# Enough for what's asked again at once (a word typed back, a card opened again); a day, as
# upstream has it, showed old answers after the database was built again.
KEPT_SECONDS = 300

kept_a_moment = cache_for(KEPT_SECONDS)
