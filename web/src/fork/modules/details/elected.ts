// Fork: an elected official's card (a mandate picked in the search, a councillor on
// a commune's card): the year they were born, their profession, then their mandates
// together, their commune's first, each with the list it was won on (web-backend
// elected.py: /elected/person), filled in when they come.
import { el, setChildren } from 'redom'
import { BACKEND_BASE_URL } from '../../config.ts'
import { electedTitle, votesText } from '../../core/elected.ts'
import { t } from '../../core/i18n.ts'
import { debugMode } from '../../services/debug-mode.ts'
import { detailsCard } from '../../ui/details.ts'
import { labelText } from './council.ts'
import type { ElectedList, ElectedMandate, ElectedPerson } from './elected.types.ts'

/** The card: their name and what was known of them (the search's line), the rest
 * when it comes. */
export function electedCard(name: string, description: string | undefined, person: string): HTMLElement {
  const section = el('section.oim-elected.oim-details-section')
  void personOf(person).then((found) => {
    if (found) showPerson(section, found)
  })
  return detailsCard(name, [[t('details.elected.what', 'What'), description]], section)
}

async function personOf(person: string): Promise<ElectedPerson | null> {
  try {
    const response = await fetch(`${BACKEND_BASE_URL}/elected/person/${person}`)
    return response.ok ? ((await response.json()) as ElectedPerson | null) : null
  } catch {
    // Out of reach: the card as the search gave it.
    return null
  }
}

function showPerson(section: HTMLElement, person: ElectedPerson) {
  const rows: [string, string | null][] = [
    [t('details.elected.born', 'Born'), person.born],
    [t('details.elected.profession', 'Profession'), person.profession]
  ]
  const known = rows.flatMap(([label, value]) => (value ? [el('tr', el('th', label), el('td', value))] : []))
  setChildren(section, [
    el('table.item_info', known),
    el('h3', t('details.elected.mandates', 'Mandates')),
    el(
      'ul',
      person.mandates.map((mandate) => el('li', mandateText(mandate)))
    )
  ])
}

/** "Maire, Molsheim, since 2026 · Molsheim Ensemble (Divers centre, 65.6%)"; the
 * register's file too with debug on. */
export function mandateText(mandate: ElectedMandate): string {
  const title = mandate.office ?? electedTitle(mandate.kind)
  const where = mandate.kind === 'cm' ? (mandate.town ?? mandate.area) : mandate.area
  const parts = [title, where]
  if (mandate.since)
    parts.push(t('details.elected.since', 'since {{year}}', { year: mandate.since.slice(0, 4) }))
  const text = parts.filter(Boolean).join(', ') + (debugMode.on ? ` (${mandate.kind})` : '')
  return mandate.list ? `${text} · ${listOf(mandate.list)}` : text
}

/** "Molsheim Ensemble (Divers centre, 65.6%)". */
function listOf(list: ElectedList): string {
  const parts = [labelText(list.label, list.label_code)]
  if (list.votes_pct !== null) parts.push(votesText(list.votes_pct))
  const known = parts.filter(Boolean)
  return known.length ? `${list.name} (${known.join(', ')})` : list.name
}
