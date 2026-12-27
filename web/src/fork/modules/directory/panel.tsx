// Fork: the directory's panel: the filters, or the list of what they find; at its
// bottom, how many, and what to do with them.
import type { Map } from 'maplibre-gl'
import { t, tn } from '../../core/i18n.ts'
import { Panel, PanelButton } from '../../ui/panel.tsx'
import { useChanges } from '../../ui/react/use-changes.ts'
import type { Found } from './backend.ts'
import { CompanyFilters } from './company-filters.tsx'
import { ResultList } from './list.tsx'
import type { Directory } from './state.ts'
import './directory.css'

/** More found than this: what would narrow the search is said. */
const MANY = 1000
/** Around what's zoomed to; the panel over the map's right. */
const FIT_PADDING = { top: 60, bottom: 60, left: 60, right: 420 }
const CLOSEST_FIT = 15

export const directoryTitle = () => t('directory.title', 'Companies and people')

interface DirectoryPanelProps {
  directory: Directory
  map: Map
  onClose: () => void
}

export function DirectoryPanel({ directory, map, onClose }: DirectoryPanelProps) {
  useChanges(directory)
  const { list, found } = directory
  const back = (
    <PanelButton title={t('directory.back', 'Back to the filters')} onClick={() => directory.backToFilters()}>
      ‹
    </PanelButton>
  )
  return (
    <Panel title={directoryTitle()} onClose={onClose} className="oim-directory" actions={list && back}>
      {list && found ? (
        <ResultList directory={directory} map={map} view={list} filters={found.filters} />
      ) : (
        <CompanyFilters key={directory.replaced} directory={directory} map={map} />
      )}
      <Outcome directory={directory} map={map} />
    </Panel>
  )
}

export function countText(count: number): string {
  return tn('directory.companies', '{{number}} company', '{{number}} companies', count, {
    number: count.toLocaleString()
  })
}

/** What the search found, or why nothing's there. */
function Outcome({ directory, map }: { directory: Directory; map: Map }) {
  const { found, searching, problem } = directory
  if (problem) return <p className="oim-directory-outcome oim-directory-problem">{problem}</p>
  if (!found && !searching)
    return (
      <p className="oim-directory-outcome">
        {t('directory.first', 'Fill in a filter: what it finds is shown on the map.')}
      </p>
    )
  return (
    <div className="oim-directory-outcome" aria-live="polite">
      <strong>
        {searching && <span className="oim-spinner" />}
        {found ? countText(found.result.count) : t('directory.searching', 'Searching…')}
      </strong>
      {found && <Actions directory={directory} map={map} found={found.result} />}
      {found && !directory.list && <Narrower directory={directory} found={found.result} />}
    </div>
  )
}

function Actions({ directory, map, found }: { directory: Directory; map: Map; found: Found }) {
  const { bounds } = found
  return (
    <span className="oim-directory-actions">
      {bounds && !directory.list && (
        <button type="button" className="oim-button" onClick={() => directory.show({})}>
          {t('directory.list', 'List')}
        </button>
      )}
      {bounds && (
        <button
          type="button"
          className="oim-button"
          onClick={() => map.fitBounds(bounds, { padding: FIT_PADDING, maxZoom: CLOSEST_FIT })}
        >
          {t('directory.zoom', 'Zoom to them')}
        </button>
      )}
      <button type="button" className="oim-button" onClick={() => directory.clear()}>
        {t('directory.clear', 'Clear')}
      </button>
    </span>
  )
}

/** Many found: the départements with the most, each a click away. */
function Narrower({ directory, found }: { directory: Directory; found: Found }) {
  const { area, near, inside } = directory.filters
  if (found.count <= MANY || area || near || inside || found.departements.length < 2) return null
  return (
    <div className="oim-directory-narrower">
      <small>{t('directory.most-in', 'Most of them in:')}</small>
      <div className="oim-chips">
        {found.departements.map(({ code, name, count }) => (
          <button
            key={code}
            type="button"
            className="oim-chip"
            onClick={() => directory.add('area', `departement:${code}`, name)}
          >
            {name} {count.toLocaleString()}
          </button>
        ))}
      </div>
    </div>
  )
}
