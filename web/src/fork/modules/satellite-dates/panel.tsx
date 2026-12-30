// Fork: the satellite dates' panel: the saved places, or the one that's open.
import type { Map } from 'maplibre-gl'
import { t } from '../../core/i18n.ts'
import { Panel, PanelButton } from '../../ui/panel.tsx'
import { useChanges } from '../../ui/react/use-changes.ts'
import type { Place } from './backend.ts'
import type { Outlines } from './outlines.ts'
import { PlaceView } from './place-view.tsx'
import { PlacesList } from './places-list.tsx'
import type { SavedPlaces } from './places.ts'
import { areaName } from './squares.ts'
import type { Timeline } from './timeline.ts'
import './satellite-dates.css'

export const panelTitle = () => t('satellite-dates.title', 'Satellite images by date')

export interface PanelProps {
  places: SavedPlaces
  timeline: Timeline
  outlines: Outlines
  map: Map
  /** Opens a place: its images on the map, the map on it. */
  goTo: (place: Place) => void
  onClose: () => void
}

export function SatelliteDatesPanel(props: PanelProps) {
  const { places, timeline, onClose } = props
  useChanges(places)
  const { area, problem } = places
  const back = (
    <PanelButton title={t('satellite-dates.back', 'Back to the places')} onClick={() => places.goTo(null)}>
      ‹
    </PanelButton>
  )
  return (
    <Panel title={panelTitle()} onClose={onClose} className="oim-sd" actions={area && back}>
      {area ? (
        <PlaceView key={areaName(area)} area={area} places={places} timeline={timeline} />
      ) : (
        <PlacesList {...props} />
      )}
      {problem && <p className="oim-sd-problem">{problem}</p>}
    </Panel>
  )
}
