// Fork: a commune's council on its card (a commune, a postcode or a town picked in
// the search): its lists that won seats in the 2026 election, then its members, the
// mayor first, then the deputy mayors in order (web-backend elected.py:
// /elected/council), filled in when it comes. A member's name opens their card.
import { el, setChildren } from 'redom'
import { BACKEND_BASE_URL } from '../../config.ts'
import { votesText } from '../../core/elected.ts'
import { t } from '../../core/i18n.ts'
import { debugMode } from '../../services/debug-mode.ts'
import type { Council, CouncilList, CouncilMember } from './elected.types.ts'

/** Opens a person's card: their number and name. */
export type OpenPerson = (person: string, name: string) => void

/** The section, empty until the council comes (and left so outside France's
 * communes, or without the register's extra data). */
export function councilSection(longitude: number, latitude: number, openPerson: OpenPerson): HTMLElement {
  const section = el('section.oim-council.oim-details-section')
  void councilAt(longitude, latitude).then((council) => {
    if (council) showCouncil(section, council, openPerson)
  })
  return section
}

async function councilAt(longitude: number, latitude: number): Promise<Council | null> {
  try {
    const response = await fetch(`${BACKEND_BASE_URL}/elected/council?lon=${longitude}&lat=${latitude}`)
    return response.ok ? ((await response.json()) as Council | null) : null
  } catch {
    // Out of reach: the card without its council.
    return null
  }
}

function showCouncil(section: HTMLElement, council: Council, openPerson: OpenPerson) {
  if (council.members.length === 0) return
  // The lists come with the most seats first: the majority's.
  const majority = council.lists[0]?.name ?? null
  const members = council.members.map((member) =>
    el('li', memberName(member, openPerson), memberDetails(member, majority))
  )
  setChildren(section, [
    el('h3', t('details.council.title', 'Council of {{commune}}', { commune: council.commune.name })),
    el(
      'ul.oim-council-lists',
      council.lists.map((list) => el('li', listText(list)))
    ),
    el('ul.oim-council-members', members)
  ])
}

function memberName(member: CouncilMember, openPerson: OpenPerson): HTMLElement {
  const link = el('button.oim-details-link', member.name, { type: 'button' })
  link.addEventListener('click', () => openPerson(member.person, member.name))
  return link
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
