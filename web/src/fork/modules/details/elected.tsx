// Fork: an elected official's card (a councillor clicked on a commune's card): the year they
// were born, their profession, then their mandates together, their commune's first, each with the list it was won on (web-backend
// elected.py: /elected/person), filled in when they come.
import { BACKEND_BASE_URL } from '../../config.ts'
import { electedTitle, votesText } from '../../core/elected.ts'
import { t } from '../../core/i18n.ts'
import { debugMode } from '../../services/debug-mode.ts'
import { DetailsCard, type DetailsRow } from '../../ui/details.tsx'
import { useChanges } from '../../ui/react/use-changes.ts'
import { useLoaded } from '../../ui/react/use-loaded.ts'
import { labelText } from './council.tsx'
import type { ElectedList, ElectedMandate, ElectedPerson } from './elected.types.ts'

/** The card: their name, the rest when it comes. */
export function ElectedCard({ name, person }: { name: string; person: string }) {
  useChanges(debugMode)
  const found = useLoaded(personOf, person)
  const rows: DetailsRow[] = [
    [t('details.elected.born', 'Born'), found?.born],
    [t('details.elected.profession', 'Profession'), found?.profession]
  ]
  return (
    <DetailsCard title={name} rows={rows}>
      {found && <Mandates mandates={found.mandates} />}
    </DetailsCard>
  )
}

function Mandates({ mandates }: { mandates: ElectedMandate[] }) {
  return (
    <section className="oim-elected oim-details-section">
      <h3>{t('details.elected.mandates', 'Mandates')}</h3>
      <ul>
        {mandates.map((mandate, at) => (
          <li key={at}>{mandateText(mandate)}</li>
        ))}
      </ul>
    </section>
  )
}

async function personOf(person: string): Promise<ElectedPerson | null> {
  try {
    const response = await fetch(`${BACKEND_BASE_URL}/elected/person/${person}`)
    return response.ok ? ((await response.json()) as ElectedPerson | null) : null
  } catch {
    // Out of reach: the card with their name alone.
    return null
  }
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
