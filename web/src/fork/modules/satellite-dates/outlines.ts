// Fork: the squares drawn on the map: those of the saved places while the panel is open,
// the one it's on, and the one under the pointer while a new place is chosen.
import type { GeoJSONSource, Map } from 'maplibre-gl'
import type { Feature, FeatureCollection, Polygon } from 'geojson'
import { hasStyle } from '../../core/map-style.ts'
import { mapMode } from '../../services/map-mode.ts'
import { type Area, areaAround, areaName, areaNamed, cornersOf } from './squares.ts'
import type { SavedPlaces } from './places.ts'

const OUTLINES = 'satellite-dates-outlines'
const MODE = 'satellite-dates'
/** ui/panel.css --oim-primary, and My layers' selection: a map's paint can't read CSS. */
const SAVED_COLOUR = '#1565c0'
const CHOSEN_COLOUR = '#ffd600'

export class Outlines {
  private pointed: Area | null = null
  private isShown = false

  constructor(
    private readonly map: Map,
    private readonly places: SavedPlaces
  ) {
    places.onChange(() => this.draw())
    map.on('style.load', () => this.draw())
  }

  /** With the panel. */
  show(isShown: boolean) {
    this.isShown = isShown
    if (!isShown) this.stopChoosing()
    this.draw()
  }

  /** A click on the map chooses the area around it; Escape, or another tool, gives up.
   * `ended`: either way. */
  choose(across: number, chosen: (area: Area) => void, ended: () => void) {
    mapMode.enter({
      name: MODE,
      cursor: 'crosshair',
      mousemove: ({ lngLat }) => this.point(areaAround([lngLat.lng, lngLat.lat], across)),
      click: ({ lngLat }) => {
        chosen(areaAround([lngLat.lng, lngLat.lat], across))
        // Once the map is done with this click, or it would open what's under it.
        window.setTimeout(() => this.stopChoosing())
      },
      exit: () => {
        this.point(null)
        ended()
      }
    })
  }

  stopChoosing() {
    mapMode.leave(MODE)
  }

  private point(area: Area | null) {
    if (this.pointed && area && areaName(area) === areaName(this.pointed)) return
    this.pointed = area
    this.draw()
  }

  private draw() {
    if (!hasStyle(this.map)) return
    this.addLayer()
    this.map.getSource<GeoJSONSource>(OUTLINES)?.setData(this.outlines())
  }

  private outlines(): FeatureCollection<Polygon> {
    const chosen = this.pointed ?? this.places.area
    const saved = this.places.all.map((place) => outlineOf(areaNamed(place.area), false))
    const features = [...saved, ...(chosen ? [outlineOf(chosen, true)] : [])]
    return { type: 'FeatureCollection', features: this.isShown ? features : [] }
  }

  private addLayer() {
    if (this.map.getSource(OUTLINES)) return
    this.map.addSource(OUTLINES, { type: 'geojson', data: this.outlines() })
    this.map.addLayer({
      id: OUTLINES,
      type: 'line',
      source: OUTLINES,
      paint: {
        'line-color': ['case', ['get', 'chosen'], CHOSEN_COLOUR, SAVED_COLOUR],
        'line-width': ['case', ['get', 'chosen'], 4, 2]
      }
    })
  }
}

function outlineOf(area: Area, chosen: boolean): Feature<Polygon> {
  const corners = cornersOf(area)
  return {
    type: 'Feature',
    properties: { chosen },
    geometry: { type: 'Polygon', coordinates: [[...corners, corners[0]]] }
  }
}
