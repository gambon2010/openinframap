// Fork: the others with My layers open (state/presence.ts), in the toolbar: their
// initials, each in their colour, the one their selection has on the map.
import './people.css'
import { t } from '../../../core/i18n.ts'
import { useChanges } from '../../../ui/react/use-changes.ts'
import { initials, personColour } from '../model/people.ts'
import type { Presence } from '../state/presence.ts'

/** More than this: "+3". */
const SHOWN = 4

export function People({ presence }: { presence: Presence }) {
  useChanges(presence)
  const { people } = presence
  if (!people.length) return null
  const [shown, more] = [people.slice(0, SHOWN), people.slice(SHOWN)]
  return (
    <div className="oim-ul-toolbar-group oim-ul-people" aria-label={t('userlayers.people', 'Also here')}>
      {shown.map(({ id, name }) => (
        <span
          key={id}
          className="oim-ul-person"
          style={{ background: personColour(id) }}
          title={t('userlayers.person-here', '{{name}} has My layers open', { name })}
        >
          {initials(name)}
        </span>
      ))}
      {more.length > 0 && (
        <span className="oim-ul-people-more" title={more.map(({ name }) => name).join(', ')}>
          +{more.length}
        </span>
      )}
    </div>
  )
}
