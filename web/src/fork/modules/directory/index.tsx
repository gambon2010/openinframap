// Fork: companies and people (docs/plans/archive/companies-and-people.md): a panel to
// filter France's companies, the people running them and the elected officials, everything
// found drawn on the map and listed. The button among the map's opens it (panel.tsx); the
// search is state.ts's, run by the backend (web-backend/src/fork/directory/).
import { addLegend } from '../../services/legend.ts'
import { searchDirectory } from '../../services/requests.ts'
import type { ForkModule } from '../../types.ts'
import { dockPanel } from '../../ui/dock.tsx'
import { BriefcaseIcon } from '../../ui/icons.tsx'
import { LEFT_ORDER, leftColumn } from '../../ui/left-column.tsx'
import { MapButton, addMapButton } from '../../ui/map-button.tsx'
import { DirectoryChip } from './chip.tsx'
import { followClicks } from './clicks.ts'
import { FOUND_COLOUR } from './directory.constants.ts'
import { FoundLayers } from './layers.ts'
import { DirectoryPanel, countText, directoryTitle } from './panel.tsx'
import { Directory } from './state.ts'

const BUTTON = 'oim-directory-button'

const directoryModule: ForkModule = {
  init: ({ map }) => {
    const directory = new Directory()
    // The click is the dock's (ui/dock.tsx).
    addMapButton(
      map,
      <MapButton className={BUTTON} title={directoryTitle()} onClick={() => undefined}>
        <BriefcaseIcon />
      </MapButton>
    )
    const button = map.getContainer().querySelector<HTMLElement>(`.${BUTTON}`)
    if (!button) return
    const panel = dockPanel(map, button, ({ onClose }) => (
      <DirectoryPanel directory={directory} map={map} onClose={onClose} />
    ))
    leftColumn.add(<DirectoryChip directory={directory} panel={panel} />, LEFT_ORDER.chip)
    const layers = new FoundLayers(map)
    directory.onChange(() => layers.show(directory.found?.filters ?? null))
    followClicks(map, directory, () => panel.set(true))
    searchDirectory.answer((asked) => {
      directory.replace(asked)
      panel.set(true)
    })
    addLegend(() => legendOf(directory))
  }
}

/** The printed map's line for them. */
function legendOf({ found, title }: Directory) {
  if (!found) return []
  const label = `${title} (${countText(found)})`
  return [{ title: directoryTitle(), entries: [{ label, colour: FOUND_COLOUR, shape: 'dot' as const }] }]
}

export default directoryModule
