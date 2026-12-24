// Fork: what a measurement's card adds (measure.tsx): a line of sight's answer, range
// rings' distances, a distance's or an area's legs.
import { t } from '../../../core/i18n.ts'
import { formatDistance, formatLength, parseDistances, parseLength } from '../../../core/earth.ts'
import { measurePrefs } from '../../../services/measure-prefs.ts'
import { useCommitted } from '../../../ui/react/committed.ts'
import { useChanges } from '../../../ui/react/use-changes.ts'
import { legBearing, legsOf, summary, withLegLength } from '../measure/features.ts'
import type { Measurement } from '../measure/features.types.ts'
import { openSightPanel } from '../measure/sight-panel.tsx'
import { sightVerdict } from '../measure/sight-verdict.ts'
import { type SightResult, type SightSettings, sightSettingsOf } from '../measure/sight.ts'
import { useSight } from '../measure/use-sight.ts'
import type { FeatureProps, UserFeature } from '../model/model.ts'
import { areaCrossesItself } from '../model/shapes.ts'
import { ActionButton } from '../ui/buttons.tsx'

type Update = (changes: Partial<FeatureProps>) => void

interface SightCardProps {
  measurement: Measurement
  item: UserFeature
  update: Update
}

/** A line of sight: whether it's seen and what hides it, once the backend answers
 * (measure/sight.ts), and a button opening its profile in a split screen, where its
 * heights are set too (measure/sight-panel.tsx). */
export function SightCard({ measurement: { points }, item, update }: SightCardProps) {
  const settings = sightSettingsOf(item.properties)
  const answer = useSight(points[0], points[points.length - 1], settings)
  return (
    <>
      <strong className="oim-ul-sight-result">
        {answer ? (
          sightWords(answer.result, settings)
        ) : (
          <>
            <span className="oim-spinner" aria-hidden="true" />
            {t('userlayers.sight-asking', 'Looking at the terrain…')}
          </>
        )}
      </strong>
      <ActionButton onClick={() => openSightPanel(item.id, update)}>
        {t('userlayers.sight-open', 'Open the profile')}
      </ActionButton>
    </>
  )
}

function sightWords(result: SightResult | null, settings: SightSettings): string {
  if (!result || result.target_seen === null)
    return t('userlayers.sight-unknown', 'No terrain here: no answer.')
  return sightVerdict(result, settings)
}

/** Range rings: their distances, typed ("1, 5, 10 km", "500 m", "3 nm"). */
export function RingsCard({ item, update }: { item: UserFeature; update: Update }) {
  const radii = item.properties.radii ?? measurePrefs.radii
  const shown = radii.map(formatDistance).join(', ')
  const field = useCommitted<HTMLInputElement>(shown, (text) => {
    const value = parseDistances(text)
    if (!value.length) return
    update({ radii: value })
    // New rings get these too.
    measurePrefs.set({ radii: value })
  })
  return (
    <div className="oim-ul-detail">
      <span className="oim-ul-detail-name">{t('userlayers.ring-distances', 'Ring distances')}</span>
      <input type="text" data-field="radii" defaultValue={shown} ref={field} />
    </div>
  )
}

interface LegsCardProps {
  measurement: Measurement
  setGeometry: (geometry: GeoJSON.Geometry) => void
}

/** A distance's or an area's legs: each one's length (typed over: its end moves
 * along the same bearing, the legs after it follow) and bearing. */
export function LegsCard({ measurement, setGeometry }: LegsCardProps) {
  useChanges(measurePrefs)
  const isArea = measurement.type === 'area'
  const legs = legsOf(measurement)
  /** The whole with a leg's new length; false when it can't have it. */
  const setLength = (leg: number, metres: number): boolean => {
    const points = withLegLength(measurement.points, leg, metres)
    // An area that would cross itself: refused (model/shapes.ts).
    if (isArea && areaCrossesItself(points)) return false
    setGeometry(
      isArea
        ? { type: 'Polygon', coordinates: [[...points, points[0]]] }
        : { type: 'LineString', coordinates: points }
    )
    return true
  }
  return (
    <>
      <h4 className="oim-ul-legs-title">{t('userlayers.legs', 'Legs (type a length to change it)')}</h4>
      {legs.map((leg, i) => (
        <LegRow
          key={i}
          number={i + 1}
          length={leg.length}
          bearing={legBearing(leg.from, leg.to, measurePrefs.north)}
          // An area's closing leg follows from the others.
          fixed={isArea && i === legs.length - 1}
          setLength={(metres) => setLength(i, metres)}
        />
      ))}
      <div className="oim-ul-detail">
        <span className="oim-ul-detail-name">{t('userlayers.measure-total', 'In all')}</span>
        <strong>{summary(measurement, measurePrefs.north)}</strong>
      </div>
    </>
  )
}

interface LegRowProps {
  /** From 1. */
  number: number
  /** Metres. */
  length: number
  bearing: string
  fixed: boolean
  setLength: (metres: number) => boolean
}

function LegRow({ number, length, bearing, fixed, setLength }: LegRowProps) {
  const shown = formatLength(length)
  const field = useCommitted<HTMLInputElement>(shown, (text, input) => {
    const metres = parseLength(text)
    if (metres !== null && setLength(metres)) return
    if (metres !== null) {
      input.setCustomValidity(
        t('userlayers.area-crossing', "Not there: the area's outline would cross itself.")
      )
      input.reportValidity()
    }
    input.value = shown
  })
  const name = t('userlayers.leg-n', 'Leg {{n}}', { n: number })
  return (
    <div className="oim-ul-detail oim-ul-leg">
      <span className="oim-ul-detail-name">{name}</span>
      <input
        type="text"
        className="oim-ul-leg-length"
        data-field={`leg-${number - 1}`}
        aria-label={name}
        disabled={fixed}
        defaultValue={shown}
        ref={field}
        onInput={(event) => event.currentTarget.setCustomValidity('')}
      />
      <small>{bearing}</small>
    </div>
  )
}
