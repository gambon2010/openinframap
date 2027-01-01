// Fork: a map feature's details as the panel on the left shows them (details-panel.tsx):
// a module's own card (DetailsCard), or upstream's (popup/infopopup.ts), and what the
// modules add to either (a height, where a power line goes, a status...).
import { type ComponentType, type ReactNode, createContext, useContext, useState } from 'react'
import { createPortal } from 'react-dom'
import type { MapGeoJSONFeature } from 'maplibre-gl'
import { debugMode } from '../services/debug-mode.ts'
import { PlainElement, slot } from './react/mount.tsx'
import { useChanges } from './react/use-changes.ts'
import './details.css'

/** Where something added to the details goes: a row (<tr>) at the end of their table,
 * right under the table (what matters most), a line after what's there, or a section at
 * the end. */
type ExtraPlace = 'row' | 'under-rows' | 'line' | 'section'

/** What a module adds to a feature's details: drawn for every feature, it shows
 * nothing (null) for those it has nothing to say of. */
type DetailsExtra = ComponentType<{ feature: MapGeoJSONFeature }>

const extras: { place: ExtraPlace; Extra: DetailsExtra }[] = []

export function addDetailsExtra(place: ExtraPlace, Extra: DetailsExtra) {
  extras.push({ place, Extra })
}

const shownListeners: ((feature: MapGeoJSONFeature) => void)[] = []

/** Called each time a feature's details are shown (to light more of it on the map). */
export function onFeatureShown(listener: (feature: MapGeoJSONFeature) => void) {
  shownListeners.push(listener)
}

export function featureShown(feature: MapGeoJSONFeature) {
  for (const listener of shownListeners) listener(feature)
}

/** A module's own card for a feature; undefined: not one of its. */
type FeatureCard = (feature: MapGeoJSONFeature) => ReactNode | undefined

const cards: FeatureCard[] = []

/** fork/index.ts: the modules' cards (types.ts popup.card). */
export function addFeatureCard(card: FeatureCard) {
  cards.push(card)
}

/** The card of the first module that has one for a feature. */
export function featureCard(feature: MapGeoJSONFeature): ReactNode | undefined {
  for (const card of cards) {
    const own = card(feature)
    if (own !== undefined) return own
  }
  return undefined
}

/** The clicked feature a card is about; none for a card opened from the search. */
const ClickedFeature = createContext<MapGeoJSONFeature | null>(null)

function Extras({ place }: { place: ExtraPlace }) {
  const feature = useContext(ClickedFeature)
  if (!feature) return null
  return extras.map(({ place: its, Extra }, at) =>
    its === place ? <Extra key={at} feature={feature} /> : null
  )
}

/** A module's card, with what the others add. */
export function FeatureDetails({ feature, card }: { feature: MapGeoJSONFeature; card: ReactNode }) {
  return <ClickedFeature value={feature}>{card}</ClickedFeature>
}

/** Upstream's details, with what the modules add: its table's rows, before its footer
 * (its links), at its end. */
export function UpstreamDetails({ feature, element }: { feature: MapGeoJSONFeature; element: Element }) {
  const table = element.querySelector('table.item_info')
  const [{ underRows, lines }] = useState(() => {
    const holders = { underRows: slot(), lines: slot() }
    table?.after(holders.underRows)
    element.insertBefore(holders.lines, element.querySelector('.oim-info-footer'))
    return holders
  })
  return (
    <ClickedFeature value={feature}>
      <PlainElement element={element} />
      {table &&
        createPortal(
          <tbody>
            <Extras place="row" />
          </tbody>,
          table
        )}
      {createPortal(<Extras place="under-rows" />, underRows)}
      {createPortal(<Extras place="line" />, lines)}
      {createPortal(<Extras place="section" />, element)}
    </ClickedFeature>
  )
}

/** A details row: its label and its value (nothing: the row is left out). */
export type DetailsRow = [label: string, value: ReactNode]

interface DetailsCardProps {
  title: string
  rows?: DetailsRow[]
  /** Under the table (a company's people...). */
  children?: ReactNode
  /** Where its data comes from (not OpenStreetMap: open data from...): shown only with
   * the debug info on, at the end. */
  source?: ReactNode
}

/**
 * A map feature's details as the panel shows them: a title, a table of the rows
 * that have a value, and what goes under it. For modules that write their own
 * (popup.card in types.ts), and search results.
 */
export function DetailsCard({ title, rows = [], children, source }: DetailsCardProps) {
  useChanges(debugMode)
  const feature = useContext(ClickedFeature)
  const known = rows.filter(([, value]) => value)
  return (
    <div className="oim-popup-content">
      <div className="oim-popup-header">
        <h3>{title}</h3>
      </div>
      {(feature || known.length > 0) && (
        <table className="item_info">
          <tbody>
            {known.map(([label, value]) => (
              <DetailsLine key={label} label={label} value={value} />
            ))}
            <Extras place="row" />
          </tbody>
        </table>
      )}
      <Extras place="under-rows" />
      {children}
      <Extras place="line" />
      <Extras place="section" />
      {debugMode.on && source && <p className="oim-source-note">{source}</p>}
    </div>
  )
}

/** Rows of details on their own, those that have a value: in a section, under a line. */
export function DetailsTable({ rows }: { rows: DetailsRow[] }) {
  const known = rows.filter(([, value]) => value)
  if (!known.length) return null
  return (
    <table className="item_info">
      <tbody>
        {known.map(([label, value]) => (
          <DetailsLine key={label} label={label} value={value} />
        ))}
      </tbody>
    </table>
  )
}

/** A row of the details' table. */
export function DetailsLine({ label, value }: { label: string; value: ReactNode }) {
  return (
    <tr>
      <th>{label}</th>
      <td>{value}</td>
    </tr>
  )
}
