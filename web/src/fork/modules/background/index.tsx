// Fork: the satellite button among the map's buttons: what's under the map's data,
// the background map or satellite imagery (the bold roads and railways over either
// are data layers: modules/roads). Pressed while imagery shows. The choice is kept
// in services/background.ts, which the imagery (modules/satellite) follows. It can be
// pressed only where there is imagery; otherwise its title says why.
import { useEffect, useState } from 'react'
import type { Map } from 'maplibre-gl'
import { t } from '../../core/i18n.ts'
import { ForkModule } from '../../types.ts'
import { SatelliteIcon } from '../../ui/icons.tsx'
import { MapButton, addMapButton } from '../../ui/map-button.tsx'
import { useChanges } from '../../ui/react/use-changes.ts'
import { background } from '../../services/background.ts'

/** Whether the imagery covers any of the map's view (none: false). */
async function imageryHere(map: Map): Promise<boolean> {
  const imagery = background.imagery()
  if (!imagery) return false
  const b = map.getBounds()
  return imagery.covers([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()])
}

/** The button's title: what it does, or why it can't. */
function titleOf(here: boolean): string {
  if (!background.imagery())
    return t(
      'background.none',
      'No satellite imagery yet. Run "bash scripts/offline-maps.sh" (your data stays): NASA Blue Marble for the whole world, Sentinel-2 10 m for your region, and in France IGN aerial photos.'
    )
  if (!here)
    return t('background.not-here', 'No satellite imagery here: move the map to where you have some.')
  return background.chosen() === 'satellite'
    ? t('background.show-map', 'Show the map')
    : t('background.show-satellite', 'Show satellite imagery')
}

function BackgroundButton({ map }: { map: Map }) {
  const choice = useChanges(background)
  const [here, setHere] = useState(false)
  useEffect(() => {
    const check = () => void imageryHere(map).then(setHere)
    check()
    map.on('moveend', check)
    return () => {
      map.off('moveend', check)
    }
    // `choice`: the imagery known since, or another choice.
  }, [map, choice])
  const satellite = background.chosen() === 'satellite'
  return (
    <MapButton
      className="oim-background-button"
      title={titleOf(here)}
      pressed={background.mode() === 'satellite'}
      // Imagery chosen stays pressable where there's none, to go back to the map.
      disabled={!here && !satellite}
      onClick={() => background.choose(satellite ? 'map' : 'satellite')}
    >
      <SatelliteIcon />
    </MapButton>
  )
}

const backgroundModule: ForkModule = {
  init: ({ map }) => addMapButton(map, <BackgroundButton map={map} />)
}

export default backgroundModule
