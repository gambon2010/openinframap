// Fork: the symbol and graphics picker of "My layers": MIL-STD-2525C symbols and
// tactical graphics (model/catalogue.ts), one row per type (a graphic's two versions
// share one, with a button for each), each with its picture.
import { Fragment, useState } from 'react'
import clsx from 'clsx'
import { t } from '../../../core/i18n.ts'
import { Chip } from '../../../ui/chip.tsx'
import { useLoaded } from '../../../ui/react/use-loaded.ts'
import { variantsOf } from '../graphics/variants.ts'
import {
  categoriesFor,
  concreteSidc,
  drawableGraphics,
  entriesOf,
  rowCode,
  searchCatalogue,
  sharedName,
  versionsOf
} from '../model/catalogue.ts'
import type { Entry, PaletteMode, Pick } from '../model/catalogue.types.ts'
import { type UnitModifiers, symbolKind, withUnitModifiers } from '../model/sidc.ts'
import type { PersonalSettings } from '../state/personal.ts'
import { Select } from '../../../ui/form.tsx'
import { AFFILIATIONS, GEOMETRY_ICONS, MAX_RESULTS } from './palette.constants.ts'
import { GraphicPicture } from './graphic-picture.tsx'
import { SymbolPicture, useSymbolsReady } from './symbol-picture.tsx'
import { ToolIcon } from './tool-icons.tsx'
import { MarkChips, echelonOptions } from './unit-marks.tsx'

/** Pictures' sizes: an identity's empty frame, a symbol, what stands for a graphic
 * until it's drawn (pixels). */
const FRAME_SIZE = 14
const SYMBOL_SIZE = 18
const KIND_SIZE = 20

/** What everything placed gets; kept from one opening to the next. */
export interface PaletteChoices {
  affiliation: string
  planned: boolean
  /** Units' echelon and marks (none at first). */
  unit: UnitModifiers
}

interface PaletteProps {
  mode: PaletteMode
  choices: PaletteChoices
  onChoose: (choices: PaletteChoices) => void
  onPick: (pick: Pick) => void
  /** Favourites and recently used: yours, kept for your account. */
  personal: PersonalSettings
  /** Something of yours changed: drawn again. */
  onPersonalChange: () => void
}

export function Palette(props: PaletteProps) {
  const { mode, choices, onChoose } = props
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<string>()
  const placeholder =
    mode === 'symbols'
      ? t('userlayers.palette.search', 'Search symbols (fire, hospital, infantry...)')
      : t('userlayers.palette.search-graphics', 'Search graphics (axis, phase line, block...)')
  return (
    <div className="oim-ul-palette">
      <input
        type="search"
        className="oim-ul-palette-search"
        placeholder={placeholder}
        autoFocus
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <Options mode={mode} choices={choices} onChoose={onChoose} />
      <div className="oim-ul-palette-body">
        <Categories mode={mode} query={query.trim()} chosen={category} onChoose={setCategory} />
        <div className="oim-ul-palette-results">
          <Results {...props} query={query.trim()} category={category} />
        </div>
      </div>
    </div>
  )
}

/** The status letter of what's placed. */
function statusOf(choices: PaletteChoices): string {
  return choices.planned ? 'A' : 'P'
}

type OptionsProps = Omit<PaletteProps, 'onPick' | 'personal' | 'onPersonalChange'>

/** Identity, then what a unit placed gets (symbols only), and Planned: one row. */
function Options({ mode, choices, onChoose }: OptionsProps) {
  const { unit } = choices
  return (
    <div className="oim-ul-palette-options">
      <span className="oim-ul-palette-label">{t('userlayers.identity', 'Identity')}</span>
      <div className="oim-ul-frames">
        {AFFILIATIONS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={clsx('oim-ul-frame', value === choices.affiliation && 'oim-on')}
            title={t(`userlayers.affiliation.${value}`, label)}
            aria-pressed={value === choices.affiliation}
            onClick={() => onChoose({ ...choices, affiliation: value })}
          >
            {/* An empty frame of that identity (a ground unit without an icon). */}
            <SymbolPicture
              sidc={`S${value}G${statusOf(choices)}U--------`}
              size={FRAME_SIZE}
              instead={value}
            />
          </button>
        ))}
      </div>
      {mode === 'symbols' && (
        <span className="oim-ul-palette-unit">
          <span className="oim-ul-palette-label">{t('userlayers.echelon-label', 'Echelon')}</span>
          <Select
            options={echelonOptions()}
            value={unit.echelon}
            onChange={(echelon) => onChoose({ ...choices, unit: { ...unit, echelon } })}
            field="palette-echelon"
          />
          <MarkChips marks={unit} onChange={(marks) => onChoose({ ...choices, unit: marks })} />
        </span>
      )}
      <Chip on={choices.planned} onToggle={(planned) => onChoose({ ...choices, planned })}>
        {t('userlayers.planned', 'Planned')}
      </Chip>
    </div>
  )
}

interface CategoriesProps {
  mode: PaletteMode
  query: string
  chosen: string | undefined
  onChoose: (category: string | undefined) => void
}

/** The categories, one per line: first your favourites and recent ones (or, while
 * searching, everything), then each category, with how many match the search. */
function Categories({ mode, query, chosen, onChoose }: CategoriesProps) {
  const first = query
    ? t('userlayers.palette.all', 'All')
    : t('userlayers.palette.mine', '★ Favourites and recent')
  const lines: [label: string, category: string | undefined][] = [
    [first, undefined],
    ...categoriesFor(mode).map((name): [string, string] => [t(`userlayers.category.${name}`, name), name])
  ]
  return (
    <nav className="oim-ul-palette-categories">
      {lines.map(([label, category]) => {
        const count = query ? searchCatalogue(query, mode, category).length : null
        return (
          <button
            key={category ?? ''}
            type="button"
            className={clsx('oim-ul-palette-category', chosen === category && 'oim-on')}
            disabled={count === 0}
            onClick={() => onChoose(category)}
          >
            <span>{label}</span>
            {count !== null && <small>{count}</small>}
          </button>
        )
      })}
    </nav>
  )
}

interface ResultsProps extends PaletteProps {
  query: string
  category: string | undefined
}

/** What matches the search in the category; without either, your favourites and the
 * last ones used. */
function Results({ query, category, ...palette }: ResultsProps) {
  const ready = useSymbolsReady()
  const drawable = useLoaded(drawableIn, palette.mode)
  if (!ready || (palette.mode === 'graphics' && !drawable))
    return t('userlayers.palette.loading', 'Loading symbols...')
  if (!query && !category) return <Yours {...palette} />
  const matches = searchCatalogue(query, palette.mode, category, palette.personal.data.recent).filter(
    ([code, , , geometry]) => !geometry || drawable?.has(code)
  )
  if (!matches.length)
    return <p className="oim-ul-hint">{t('userlayers.palette.none', 'Nothing with that name.')}</p>
  return (
    <>
      <SymbolGrid entries={matches.slice(0, MAX_RESULTS)} {...palette} />
      {matches.length > MAX_RESULTS && (
        <p className="oim-ul-hint">
          {t('userlayers.palette.more', 'Showing the first {{n}}: type more to narrow it down.', {
            n: MAX_RESULTS
          })}
        </p>
      )}
    </>
  )
}

/** The graphics that can be drawn; none asked for symbols. */
function drawableIn(mode: PaletteMode): Promise<Set<string> | null> {
  return mode === 'graphics' ? drawableGraphics() : Promise.resolve(null)
}

/** Your favourites, then the last ones used. */
function Yours(palette: PaletteProps) {
  const { favourites, recent } = palette.personal.data
  const lists: [title: string, codes: string[]][] = [
    [t('userlayers.palette.favourites', 'Favourites'), favourites],
    [t('userlayers.palette.recent', 'Recently used'), recent]
  ]
  return lists.map(([title, codes]) => {
    const entries = entriesOf(codes, palette.mode, recent)
    if (!entries.length) return null
    return (
      <Fragment key={title}>
        <h4>{title}</h4>
        <SymbolGrid entries={entries} {...palette} />
      </Fragment>
    )
  })
}

function SymbolGrid({ entries, ...palette }: PaletteProps & { entries: Entry[] }) {
  return (
    <div className="oim-ul-symbol-grid">
      {entries.map((entry) => (
        <SymbolEntry key={rowCode(entry)} entry={entry} {...palette} />
      ))}
    </div>
  )
}

/** A type: its picture (clicked, it's picked), its name, a graphic's two versions, its
 * star. */
function SymbolEntry({ entry, ...palette }: PaletteProps & { entry: Entry }) {
  const [code, name, , geometry] = entry
  const { choices, onPick, personal } = palette
  const sidcOf = (catalogueCode: string) =>
    withUnitMarks(concreteSidc(catalogueCode, choices.affiliation, statusOf(choices)), choices.unit)
  const pick = ([picked, pickedName]: Entry) => {
    personal.rememberRecent(picked)
    onPick({ sidc: sidcOf(picked), name: pickedName, geometry })
  }
  const versions = versionsOf(entry)
  const sidc = sidcOf(code)
  return (
    <div className="oim-ul-symbol-entry">
      {/* Its name is written beside it: no tooltip saying it again. */}
      <button type="button" className="oim-ul-symbol" aria-label={name} onClick={() => pick(entry)}>
        {geometry ? (
          <GraphicPicture
            sidc={sidc}
            instead={<ToolIcon id={GEOMETRY_ICONS[geometry] ?? 'graphic'} size={KIND_SIZE} />}
          />
        ) : (
          <SymbolPicture sidc={sidc} size={SYMBOL_SIZE} instead="?" />
        )}
      </button>
      <span>{versions ? sharedName(entry) : name}</span>
      {versions && <VersionButtons versions={versions} shown={entry} onPick={pick} />}
      <Star code={rowCode(entry)} {...palette} />
    </div>
  )
}

interface VersionButtonsProps {
  versions: [Entry, Entry]
  /** The one in the picture, which a click on it draws. */
  shown: Entry
  onPick: (version: Entry) => void
}

/** Which of a graphic's two versions to draw. */
function VersionButtons({ versions, shown, onPick }: VersionButtonsProps) {
  const labels = variantsOf(versions[0][0])?.variants.short()
  return (
    <div className="oim-ul-versions">
      {versions.map((version, index) => (
        <button
          key={version[0]}
          type="button"
          className={clsx(version === shown && 'oim-on')}
          title={version[1]}
          aria-label={version[1]}
          onClick={() => onPick(version)}
        >
          {labels?.[index]}
        </button>
      ))}
    </div>
  )
}

/** A unit with the echelon and marks chosen above; anything else as it is. */
function withUnitMarks(sidc: string, unit: UnitModifiers): string {
  return symbolKind(sidc) === 'unit' ? withUnitModifiers(sidc, unit) : sidc
}

function Star({ code, personal, onPersonalChange }: PaletteProps & { code: string }) {
  const starred = personal.data.favourites.includes(code)
  const toggle = () => {
    personal.toggleFavourite(code)
    onPersonalChange()
  }
  return (
    <button
      type="button"
      className={clsx('oim-ul-star', starred && 'on')}
      title={
        starred
          ? t('userlayers.unfavourite', 'Remove from favourites')
          : t('userlayers.favourite', 'Add to favourites')
      }
      onClick={toggle}
    >
      {starred ? '★' : '☆'}
    </button>
  )
}
