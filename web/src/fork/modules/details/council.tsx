// Fork: a commune's council on its card (a commune, a postcode or a town picked in
// the search): its lists that won seats in the 2026 election, then its members, the
// mayor first, then the deputy mayors in order (web-backend elected.py:
// /elected/council), filled in when it comes. A member's name opens their card.
import { BACKEND_BASE_URL } from '../../config.ts'
import { votesText } from '../../core/elected.ts'
import { t } from '../../core/i18n.ts'
import { debugMode } from '../../services/debug-mode.ts'
import { useChanges } from '../../ui/react/use-changes.ts'
import { useLoaded } from '../../ui/react/use-loaded.ts'
import type { Council, CouncilList, CouncilMember } from './elected.types.ts'

/** Opens a person's card: their number and name. */
export type OpenPerson = (person: string, name: string) => void

interface CouncilSectionProps {
  longitude: number
  latitude: number
  openPerson: OpenPerson
}

/** The section, once the council comes (none outside France's communes, or without the
 * register's extra data). */
export function CouncilSection({ longitude, latitude, openPerson }: CouncilSectionProps) {
  useChanges(debugMode)
  const council = useLoaded(councilAt, `lon=${longitude}&lat=${latitude}`)
  if (!council?.members.length) return null
  // The lists come with the most seats first: the majority's.
  const majority = council.lists[0]?.name ?? null
  return (
    <section className="oim-council oim-details-section">
      <h3>{t('details.council.title', 'Council of {{commune}}', { commune: council.commune.name })}</h3>
      <ul className="oim-council-lists">
        {council.lists.map((list, at) => (
          <li key={at}>{listText(list)}</li>
        ))}
      </ul>
      <ul className="oim-council-members">
        {council.members.map((member) => (
          <li key={member.person}>
            <button
              type="button"
              className="oim-details-link"
              onClick={() => openPerson(member.person, member.name)}
            >
              {member.name}
            </button>
            {memberDetails(member, majority)}
          </li>
        ))}
      </ul>
    </section>
  )
}

async function councilAt(place: string): Promise<Council | null> {
  try {
    const response = await fetch(`${BACKEND_BASE_URL}/elected/council?${place}`)
    return response.ok ? ((await response.json()) as Council | null) : null
  } catch {
    // Out of reach: the card without its council.
    return null
  }
}

/** What follows a member's name: ", maire, maire délégué", and their list's name when
 * it isn't the majority's (repeated on each of a city's hundred lines, it would hide
 * the opposition). */
export function memberDetails(member: CouncilMember, majority: string | null): string {
  const offices = member.offices.map((office) => `, ${office.charAt(0).toLowerCase()}${office.slice(1)}`)
  const inOpposition = member.list_name !== null && member.list_name !== majority
  const list = inOpposition ? ` (${member.list_name})` : ''
  return offices.join('') + list
}

/** "Molsheim Ensemble: Divers centre, 65.6%, 23 seats" (the label's code too with
 * debug on). */
export function listText(list: CouncilList): string {
  const parts = [labelText(list.label, list.label_code)]
  if (list.votes_pct !== null) parts.push(votesText(list.votes_pct))
  parts.push(seatsText(list.seats))
  return `${list.name}: ${parts.filter(Boolean).join(', ')}`
}

/** A list's political label, its code too with debug on; none when it had none. */
export function labelText(label: string | null, code: string | null): string | undefined {
  if (!label) return undefined
  return debugMode.on && code ? `${label} (${code})` : label
}

function seatsText(seats: number): string {
  return seats === 1
    ? t('details.council.seat', '1 seat')
    : t('details.council.seats', '{{count}} seats', { count: seats })
}
