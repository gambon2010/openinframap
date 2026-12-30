// Fork: satellite images of chosen places, by date (docs/plans/archive/satellite-dates.md):
// a square of the map is chosen, Sentinel-2's images of it are downloaded for the dates
// ticked, and kept; a bar at the bottom goes from one date to another. The map's own
// imagery (modules/satellite) stays as it is. The backend: satellite_dates/.
import type { Map } from 'maplibre-gl'
import type { ForkModule } from '../../types.ts'
import { dockPanel } from '../../ui/dock.tsx'
import { SatelliteDatesIcon } from '../../ui/icons.tsx'
import { MapButton, addMapButton } from '../../ui/map-button.tsx'
import { slotIn } from '../../ui/react/mount.tsx'
import type { Place } from './backend.ts'
import { DatesBar } from './bar.tsx'
import { Outlines } from './outlines.ts'
import { SatelliteDatesPanel, panelTitle } from './panel.tsx'
import { DayPicture } from './picture.ts'
import { SavedPlaces } from './places.ts'
import { PlaceSearch } from './search.ts'
import { areaNamed, edgesOf } from './squares.ts'
import { Timeline } from './timeline.ts'

const BUTTON = 'oim-satellite-dates-button'
/** Around a place gone to: the panel over the map's right, the bar at its bottom. */
const FIT_PADDING = { top: 60, bottom: 130, left: 60, right: 420 }

const places = new SavedPlaces()
const placeSearch = new PlaceSearch(() => places.all)
let openPlace: ((place: Place) => void) | undefined

const satelliteDates: ForkModule = {
  searchProviders: () => [placeSearch],
  searchSelected: (result) => {
    const place = placeSearch.picked(result)
    if (place) openPlace?.(place)
  },
  init: ({ map }) => {
    const timeline = new Timeline()
    const outlines = new Outlines(map, places)
    new DayPicture(map, timeline)
    places.onChange(() => timeline.update(places.all))
    slotIn(map.getContainer(), <DatesBar timeline={timeline} />)

    // The click is the dock's (ui/dock.tsx).
    addMapButton(
      map,
      <MapButton className={BUTTON} title={panelTitle()} onClick={() => undefined}>
        <SatelliteDatesIcon />
      </MapButton>
    )
    const button = map.getContainer().querySelector<HTMLElement>(`.${BUTTON}`)
    if (!button) return
    const goTo = (place: Place) => {
      places.goTo(areaNamed(place.area))
      timeline.open(place)
      fit(map, place)
    }
    const panel = dockPanel(map, button, ({ onClose }) => (
      <SatelliteDatesPanel {...{ places, timeline, outlines, map, goTo, onClose }} />
    ))
    panel.onChange(() => {
      outlines.show(panel.open)
      if (panel.open) void places.refresh()
    })
    openPlace = (place) => {
      panel.set(true)
      goTo(place)
    }
    // Known from the start: the search box finds them.
    void places.refresh()
  }
}

function fit(map: Map, place: Place) {
  const { west, south, east, north } = edgesOf(areaNamed(place.area))
  map.fitBounds([west, south, east, north], { padding: FIT_PADDING })
}

export default satelliteDates
