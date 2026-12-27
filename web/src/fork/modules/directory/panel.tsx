// Fork: the directory's panel: the filters, or the list of what they find; at its
// bottom, how many, and what to do with them.
import type { Map } from 'maplibre-gl'
import { t, tn } from '../../core/i18n.ts'
import { Panel, PanelButton } from '../../ui/panel.tsx'
import { useChanges } from '../../ui/react/use-changes.ts'
import { AllFilters } from './all-filters.tsx'
import type { Found } from './backend.ts'
import { type FilterName, type Filters } from './filters.ts'
import { ResultList } from './list.tsx'
import type { Directory, FoundSearch } from './state.ts'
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
        <AllFilters key={directory.replaced} directory={directory} map={map} />
      )}
      <Outcome directory={directory} map={map} />
    </Panel>
  )
}

/** How many were found: "2,304 companies", "12 people". */
export function countText({ filters, result: { count } }: FoundSearch): string {
  const number = count.toLocaleString()
  return filters.people
    ? tn('directory.people', '{{number}} person', '{{number}} people', count, { number })
    : tn('directory.companies', '{{number}} company', '{{number}} companies', count, { number })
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
        {found ? countText(found) : t('directory.searching', 'Searching…')}
      </strong>
      {found && <Actions directory={directory} map={map} found={found.result} />}
      {found && found.result.unplaced > 0 && (
        <small className="oim-directory-unplaced">
          {t('directory.unplaced', '+ {{number}} not on the map: their place isn’t known', {
            number: found.result.unplaced.toLocaleString()
          })}
        </small>
      )}
      {found && !directory.list && found.result.count > MANY && (
        <Narrower directory={directory} found={found} />
      )}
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

/** Many found: what else would narrow them, and the départements with the most, each a
 * click away. */
function Narrower({ directory, found }: { directory: Directory; found: FoundSearch }) {
  const { filters, result } = found
  const unused = helpfulFilters(filters)
  return (
    <div className="oim-directory-narrower">
      {unused.length > 0 && (
        <small>
          {t('directory.would-help', 'To find fewer: {{filters}}.', { filters: unused.join(', ') })}
        </small>
      )}
      {!keptToAPlace(filters) && result.departements.length > 1 && (
        <MostIn directory={directory} filter={departementFilter(filters)} found={result} />
      )}
    </div>
  )
}

interface MostInProps {
  directory: Directory
  /** The one a département picked is given to. */
  filter: FilterName
  found: Found
}

function MostIn({ directory, filter, found }: MostInProps) {
  return (
    <>
      <small>{t('directory.most-in', 'Most of them in:')}</small>
      <div className="oim-chips">
        {found.departements.map(({ code, name, count }) => (
          <button
            key={code}
            type="button"
            className="oim-chip"
            onClick={() => directory.add(filter, `departement:${code}`, name)}
          >
            {name} {count.toLocaleString()}
          </button>
        ))}
      </div>
    </>
  )
}

const keptToAPlace = ({ area, near, inside, home, people }: Filters) =>
  Boolean(area || near || inside || (people === 'home' && home))

/** Where they're drawn: their homes' département, else their work's. Elected officials
 * are at their town hall either way. */
const departementFilter = ({ people, office, label }: Filters): FilterName =>
  people === 'home' && !office && !label ? 'home' : 'area'

/** The filters not used yet that leave the most out, by name. */
function helpfulFilters(filters: Filters): string[] {
  const company: [FilterName, string][] = [
    ['activity', t('directory.activity', 'Activity')],
    ['opened', t('directory.opened', 'Opened')],
    ['head_offices', t('directory.head-offices', 'Head offices only')]
  ]
  const person: [FilterName, string][] = [
    ['born', t('directory.person.born', 'Born')],
    ['role', t('directory.person.role', 'Role')],
    ['activity', t('directory.activity', 'Activity')]
  ]
  const official: [FilterName, string][] = [
    ['born', t('directory.person.born', 'Born')],
    ['label', t('directory.elected.label', 'Political label')]
  ]
  const people = filters.office || filters.label ? official : person
  const helpful = filters.people ? people : company
  return helpful.filter(([name]) => !filters[name]).map(([, label]) => label)
}
