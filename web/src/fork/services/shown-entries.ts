// Fork: which Data layers entries are on, for the map's filters: something two layers
// know is drawn by one, its home, and by the other only while the home is off
// (docs/STYLE.md, "One thing, one place").
import type { ExpressionSpecification, Map } from 'maplibre-gl'
import type { LayerSwitcher } from '@russss/maplibregl-layer-switcher'
import { onEntriesChange } from './layer-entries.ts'

const SHOWN = 'oim-shown-entries'

/** Whether the entry whose layers' names start with `prefix` is on. */
export function entryIsShown(prefix: string | ExpressionSpecification): ExpressionSpecification {
  return ['in', prefix, ['array', ['coalesce', ['global-state', SHOWN], ['literal', []]]]]
}

/** Tells the map's filters which entries are on, as they're switched. */
export function tellShownEntries(map: Map, switcher: LayerSwitcher) {
  const tell = () => map.setGlobalStateProperty(SHOWN, shownPrefixes(switcher))
  onEntriesChange(switcher, tell)
  // A new style forgets it.
  map.on('style.load', tell)
  if (map.isStyleLoaded()) tell()
  else map.once('load', tell)
}

/** The layer prefixes of the entries that are on. */
export function shownPrefixes(switcher: Pick<LayerSwitcher, '_visible' | '_layerIndex'>): string[] {
  return switcher._visible.flatMap((id) => switcher._layerIndex[id]?.prefix ?? [])
}
