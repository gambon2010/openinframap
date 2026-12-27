// Fork: an item's card (editor/index.tsx): a military item's choices, one dropdown
// row each (identity, status, condition, how a graphic is drawn, echelon, mobility)
// and the marks a unit can carry as chips. They're all part of its code (sidc.ts).
import { t } from '../../../../core/i18n.ts'
import { axisWidth } from '../../graphics/graphics.ts'
import { variantsOf, withKey } from '../../graphics/variants.ts'
import { controlPoints } from '../../map/geometry.ts'
import {
  MOBILITIES,
  identity,
  mobility,
  status,
  unitModifiers,
  withIdentity,
  withMobility,
  withStatus,
  withUnitModifiers
} from '../../model/sidc.ts'
import { MarkChips, echelonOptions } from '../unit-marks.tsx'
import { CONDITIONS } from './constants.ts'
import { FormRow, type Option, Select } from '../../../../ui/form.tsx'
import { IdentityChoice } from './identity-choice.tsx'
import type { Card } from './types.ts'

/** The rows of a military item's choices (nothing for other items). */
export function ChoiceRows({ card }: { card: Card }) {
  const { military, sidc, kind, update } = card
  if (!military || !kind) return null
  const row = { sidc, onChange: (next: string) => update({ sidc: next }) }
  return (
    <>
      <IdentityRow {...row} />
      <StatusRow {...row} />
      {kind === 'graphic' ? <DrawnAsRow card={card} /> : <ConditionRow {...row} />}
      {kind === 'unit' && <EchelonRow {...row} />}
      {kind === 'unit' && <MarksRow {...row} />}
      {kind === 'equipment' && sidc[2] === 'G' && <MobilityRow {...row} />}
    </>
  )
}

interface CodeRowProps {
  sidc: string
  onChange: (sidc: string) => void
}

function IdentityRow({ sidc, onChange }: CodeRowProps) {
  return (
    <FormRow
      label={t('userlayers.identity', 'Identity')}
      help={t(
        'userlayers.identity-help',
        'Whose it is: the frame’s shape and colour (friend blue rectangle, hostile red diamond, neutral green square, unknown yellow)'
      )}
    >
      <IdentityChoice
        value={identity(sidc)}
        onChange={(code) => onChange(withIdentity(sidc, code))}
        field="identity"
      />
    </FormRow>
  )
}

/** Present or planned (the code's status; a condition is a kind of present). */
export function statusOptions(): Option[] {
  return [
    ['P', t('userlayers.status.P', 'Present')],
    ['A', t('userlayers.status.A', 'Planned')]
  ]
}

function StatusRow({ sidc, onChange }: CodeRowProps) {
  return (
    <FormRow
      label={t('userlayers.status-label', 'Status')}
      help={t(
        'userlayers.status-help',
        'Present: there now (solid outline). Planned: expected or intended (dashed outline)'
      )}
    >
      <Select
        options={statusOptions()}
        value={status(sidc) === 'A' ? 'A' : 'P'}
        onChange={(code) => onChange(withStatus(sidc, code))}
        field="status"
      />
    </FormRow>
  )
}

/** How it is, if present: fully capable, damaged, destroyed, full to capacity
 * (stored in the status's place: only for what's present). */
function ConditionRow({ sidc, onChange }: CodeRowProps) {
  const current = status(sidc)
  const planned = current === 'A'
  const options: Option[] = [
    ['', '—'],
    ...CONDITIONS.map(([code, label]): Option => [code, t(`userlayers.condition.${code}`, label)])
  ]
  return (
    <FormRow
      label={t('userlayers.condition-label', 'Condition')}
      help={t(
        'userlayers.condition-help',
        'How it is, if present: fully capable, damaged, destroyed or full to capacity (a bar under the symbol)'
      )}
    >
      <Select
        options={options}
        value={CONDITIONS.some(([code]) => code === current) ? current : ''}
        onChange={(code) => onChange(withStatus(sidc, code || 'P'))}
        field="condition"
        disabled={planned}
        title={planned ? t('userlayers.condition-planned', 'Only for what is present') : undefined}
      />
    </FormRow>
  )
}

/** A graphic's two versions (graphics/variants.ts): a task or an obstacle, an axis of
 * advance or a direction of attack. Same points: the drawing stays. */
function DrawnAsRow({ card }: { card: Card }) {
  const { feature, sidc, update } = card
  const versions = variantsOf(sidc)
  if (!versions) return null
  const { variants, index: current } = versions
  const [first, second] = variants.labels()
  const switchTo = (index: 0 | 1) => {
    if (index === current) return
    const next = withKey(sidc, variants.keys[index])
    if (!variants.arrow) {
      update({ sidc: next })
      return
    }
    // An axis has a width (its size handle); a direction of attack doesn't.
    const path = controlPoints(feature.geometry)
    update(
      index === 0
        ? { sidc: next, axis: true, axisWidth: axisWidth(path) }
        : { sidc: next, axis: undefined, axisWidth: undefined }
    )
  }
  return (
    <FormRow
      label={t('userlayers.drawn-as', 'Drawn as')}
      help={t('userlayers.drawn-as-help', 'The graphic’s other version, on the same points')}
    >
      <Select
        options={[
          ['0', first],
          ['1', second]
        ]}
        value={String(current)}
        onChange={(index) => switchTo(index === '1' ? 1 : 0)}
        field="drawn-as"
      />
    </FormRow>
  )
}

function EchelonRow({ sidc, onChange }: CodeRowProps) {
  const marks = unitModifiers(sidc)
  return (
    <FormRow
      label={t('userlayers.echelon-label', 'Echelon')}
      help={t('userlayers.echelon-help', 'Its size, from a team to an army: the marks above the frame')}
    >
      <Select
        options={echelonOptions()}
        value={marks.echelon}
        onChange={(echelon) => onChange(withUnitModifiers(sidc, { ...marks, echelon }))}
        field="echelon"
      />
    </FormRow>
  )
}

/** Headquarters, task force, dummy: each on or off. */
function MarksRow({ sidc, onChange }: CodeRowProps) {
  return (
    <FormRow
      label={t('userlayers.marked-as', 'Marked as')}
      help={t(
        'userlayers.marked-as-help',
        'Headquarters (a staff under the frame), task force (a bracket above), dummy (a dashed outline)'
      )}
    >
      <div className="oim-chips oim-ul-marks">
        <MarkChips
          marks={unitModifiers(sidc)}
          onChange={(marks) => onChange(withUnitModifiers(sidc, marks))}
        />
      </div>
    </FormRow>
  )
}

function MobilityRow({ sidc, onChange }: CodeRowProps) {
  return (
    <FormRow
      label={t('userlayers.f.mobility', 'Mobility')}
      help={t('userlayers.mobility-help', 'How it moves: the mark under the frame')}
    >
      <Select
        options={MOBILITIES}
        value={mobility(sidc)}
        onChange={(code) => onChange(withMobility(sidc, code))}
        field="mobility"
      />
    </FormRow>
  )
}
