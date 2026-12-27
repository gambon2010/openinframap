// Fork: what's on the map from the directory while its panel is closed, under the search
// box: how many and of what; a click opens the panel, × takes them off.
import { t } from '../../core/i18n.ts'
import type { Opened } from '../../ui/dock.tsx'
import { PanelButton } from '../../ui/panel.tsx'
import { useChanges } from '../../ui/react/use-changes.ts'
import { countText } from './panel.tsx'
import type { Directory } from './state.ts'

export function DirectoryChip({ directory, panel }: { directory: Directory; panel: Opened }) {
  useChanges(directory)
  useChanges(panel)
  if (!directory.found || panel.open) return null
  const text = `${countText(directory.found.result.count)}: ${directory.title}`
  return (
    <div className="maplibregl-ctrl oim-directory-chip">
      <button type="button" title={text} onClick={() => panel.set(true)}>
        {text}
      </button>
      <PanelButton title={t('directory.take-off', 'Take them off the map')} onClick={() => directory.clear()}>
        ×
      </PanelButton>
    </div>
  )
}
