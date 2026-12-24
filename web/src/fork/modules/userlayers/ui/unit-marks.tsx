// Fork: a unit's echelon and marks (headquarters, task force, dummy), chosen on its
// card (editor/choices.tsx) or before placing it (palette.tsx): the echelons as a
// dropdown's lines, the marks as chips (ui/chip.tsx).
import { Chip } from '../../../ui/chip.tsx'
import { t } from '../../../core/i18n.ts'
import type { UnitModifiers } from '../model/sidc.ts'
import { ECHELON_MARKS } from './editor/constants.ts'

/** Each echelon with its mark ("||  Battalion"), none first. */
export function echelonOptions(): [string, string][] {
  return ECHELON_MARKS.map(([code, mark, label]) => {
    const name = t(`userlayers.echelon.${code}`, label)
    return [code, code === '-' ? name : `${mark}  ${name}`]
  })
}

interface MarkChipsProps {
  marks: UnitModifiers
  onChange: (marks: UnitModifiers) => void
}

/** Headquarters, task force, dummy: a chip each, clicked on or off. */
export function MarkChips({ marks, onChange }: MarkChipsProps) {
  return (
    <>
      <Chip
        on={marks.hq}
        title={t('userlayers.f.hq-title', 'Headquarters')}
        onToggle={(hq) => onChange({ ...marks, hq })}
      >
        {t('userlayers.f.hq', 'HQ')}
      </Chip>
      <Chip
        on={marks.taskForce}
        title={t('userlayers.f.task-force-title', 'Task force: a bracket above the frame')}
        onToggle={(taskForce) => onChange({ ...marks, taskForce })}
      >
        {t('userlayers.f.task-force', 'Task force')}
      </Chip>
      <Chip
        on={marks.feint}
        title={t('userlayers.f.feint-title', 'Feint / dummy')}
        onToggle={(feint) => onChange({ ...marks, feint })}
      >
        {t('userlayers.f.feint', 'Dummy')}
      </Chip>
    </>
  )
}
