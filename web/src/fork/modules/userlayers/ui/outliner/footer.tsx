// Fork: My layers' list (index.tsx): the filter chips, and the buttons under the list
// (new layer, folder, import, export).
import { t, tn } from '../../../../core/i18n.ts'
import { Chip } from '../../../../ui/chip.tsx'
import { openContextMenuFor } from '../../../../ui/context-menu.tsx'
import { ComputersIcon } from '../../../../ui/icons.tsx'
import type { UserLayer } from '../../model/model.ts'
import { ActionButton } from '../buttons.tsx'
import { FILTERS } from './constants.ts'
import { newFolder } from './editing.ts'
import { exportEntries } from './menus.tsx'
import type { Outliner } from './outliner.ts'
import type { Filter } from './types.ts'

/** Shows or hides the filter chips; says how many are on. */
export function FilterButton({ list }: { list: Outliner }) {
  const on = list.filters.size
  return (
    <ActionButton
      className="oim-ul-filter-button"
      active={list.filtersOpen || on > 0}
      aria-expanded={list.filtersOpen}
      onClick={() => list.change(() => (list.filtersOpen = !list.filtersOpen))}
    >
      {on
        ? t('userlayers.filter-on', 'Filter ({{count}})', { count: on })
        : t('userlayers.filter-button', 'Filter')}
    </ActionButton>
  )
}

/** The filter chips (enemy, friendly, planned…). */
export function FilterChips({ list }: { list: Outliner }) {
  const setFilter = (filter: Filter, on: boolean) =>
    list.change(() => {
      if (on) list.filters.add(filter)
      else list.filters.delete(filter)
    })
  return (
    <div className="oim-chips oim-ul-filters">
      {FILTERS.map(([filter, label]) => (
        <Chip key={filter} on={list.filters.has(filter)} onToggle={(on) => setFilter(filter, on)}>
          {t(`userlayers.filter.${filter}`, label)}
        </Chip>
      ))}
    </div>
  )
}

/** New layer, new folder; import, export (in the past: export only). */
export function FooterButtons({ list }: { list: Outliner }) {
  const { inPast, actions } = list
  const shown = layersShown(list)
  const openExport = (button: HTMLButtonElement) =>
    openContextMenuFor(button, [
      { heading: t('userlayers.export-shown', 'The layers shown, as') },
      ...exportEntries(list, () => layersShown(list))
    ])
  return (
    <>
      {!inPast && (
        <>
          <ActionButton title={t('userlayers.new-layer', 'New layer')} onClick={() => actions.newLayer()}>
            {`+ ${t('userlayers.new-layer-short', 'Layer')}`}
          </ActionButton>
          <ActionButton
            title={t('userlayers.new-folder-title', 'A folder to drag layers into')}
            onClick={() => newFolder(list)}
          >
            {`+ ${t('userlayers.new-folder-short', 'Folder')}`}
          </ActionButton>
        </>
      )}
      <span className="oim-ul-footer-gap" />
      {!inPast && <ComputersButton list={list} />}
      {!inPast && (
        <ActionButton
          title={t(
            'userlayers.import-title',
            'Import a file: GeoJSON, KML or GPX (a new layer with what it has)'
          )}
          onClick={() => actions.importFile()}
        >
          ⤓
        </ActionButton>
      )}
      {shown.length > 0 && (
        <ActionButton
          title={t('userlayers.export-title', 'Export the layers shown')}
          onClick={(event) => openExport(event.currentTarget)}
        >
          <span className="oim-ul-flip">⤓</span>
        </ActionButton>
      )}
    </>
  )
}

/** The other computers' window; lit when one would like to share a layer. */
function ComputersButton({ list: { actions } }: { list: Outliner }) {
  const offers = actions.offers()
  const title = offers
    ? tn(
        'userlayers.computers-offers',
        'Other computers: a layer waits to be accepted',
        'Other computers: {{count}} layers wait to be accepted',
        offers
      )
    : t('userlayers.computers-title', 'Other computers: share layers without a server')
  return (
    <ActionButton title={title} active={offers > 0} onClick={() => actions.openComputers()}>
      <ComputersIcon />
    </ActionButton>
  )
}

/** The layers shown on the map. */
function layersShown({ store }: Outliner): UserLayer[] {
  const { layers, hidden } = store.shown
  return [...layers.values()].filter((layer) => !hidden.has(layer.id))
}
