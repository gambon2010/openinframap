// Fork: several radios selected: only the ground they all reach, on the card for several
// items (ui/editor/bulk.tsx).
import { useEffect } from 'react'
import { t } from '../../../core/i18n.ts'
import { formatArea } from '../../../core/geo.ts'
import { useChanges } from '../../../ui/react/use-changes.ts'
import type { UserFeature } from '../model/model.ts'
import { commonReach } from './common.ts'

const M2_PER_KM2 = 1e6

export function CommonReachRow({ items }: { items: UserFeature[] }) {
  useChanges(commonReach)
  const radios = items.filter(({ properties }) => properties.kind === 'radio').map(({ id }) => id)
  const selected = radios.join()
  // Others selected, or the card closed: each radio shows its own again.
  useEffect(() => () => commonReach.ask(null), [selected])
  if (radios.length < 2) return null
  const on = commonReach.ids !== null
  return (
    <label className="oim-ul-common-reach">
      <input
        type="checkbox"
        data-field="common-reach"
        checked={on}
        onChange={(event) => commonReach.ask(event.target.checked ? radios : null)}
      />{' '}
      {t('userlayers.radio.common', 'Only the ground they all reach')}
      {on && commonReach.km2 !== null && <strong> {formatArea(commonReach.km2 * M2_PER_KM2)}</strong>}
    </label>
  )
}
