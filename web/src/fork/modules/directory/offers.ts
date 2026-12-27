// Fork: what the filters offer for what's typed: the activities at every level, the
// companies' legal forms, what people are in them, the offices, the places.
import { electedTitle } from '../../core/elected.ts'
import { t } from '../../core/i18n.ts'
import { type Choice, areasNamed, filterChoices } from './backend.ts'
import type { Offered } from './picker.tsx'

const MOST_OFFERED = 30

/** Lower case without accents: "Hôtellerie" is found by "hotel". */
const plain = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')

/** The choices having every word typed, in their name or code. */
export function matching(choices: Choice[], typed: string): Choice[] {
  const words = plain(typed).split(/\s+/).filter(Boolean)
  return choices
    .filter(({ code, label }) => {
      const text = plain(`${code} ${label}`)
      return words.every((word) => text.includes(word))
    })
    .slice(0, MOST_OFFERED)
}

const withCode = ({ code, label }: Choice): Offered => ({ code, label, more: code })

export async function offerActivities(typed: string): Promise<Offered[]> {
  return matching((await filterChoices()).activities, typed).map(withCode)
}

/** The forms most asked for, each a whole group of INSEE's (its codes' first digits). */
const wideForms = (): Choice[] => [
  { code: '1000', label: t('directory.form.sole-trader', 'Sole trader') },
  { code: '54', label: t('directory.form.sarl', 'SARL, EURL') },
  { code: '57', label: t('directory.form.sas', 'SAS, SASU') },
  { code: '55', label: t('directory.form.sa', 'SA') },
  { code: '65', label: t('directory.form.civil', 'Civil company (SCI, SCP…)') },
  { code: '92', label: t('directory.form.association', 'Association') },
  { code: '7', label: t('directory.form.public', 'State, local authorities, public bodies') }
]

export async function offerForms(typed: string): Promise<Offered[]> {
  const wide = wideForms()
  const forms = (await filterChoices()).legal_forms.filter(({ code }) => code !== wide[0].code)
  return matching([...wide, ...forms], typed).map(withCode)
}

export async function offerRoles(typed: string): Promise<Offered[]> {
  return matching((await filterChoices()).roles, typed)
}

export async function offerLabels(typed: string): Promise<Offered[]> {
  return matching((await filterChoices()).political_labels, typed)
}

/** The register's files whose members have no other office asked for (web-backend
 * directory/filters.py OFFICE). */
const ELECTED_KINDS = ['cm', 'epci', 'ca', 'cd', 'cr', 'ma', 'dep', 'sen', 'rpe', 'consfde', 'afe']

const offices = (): Choice[] => [
  { code: 'mayor', label: t('directory.elected.mayor', 'Mayor') },
  { code: 'deputy_mayor', label: t('directory.elected.deputy-mayor', 'Deputy mayor') },
  ...ELECTED_KINDS.map((kind) => ({ code: kind, label: electedTitle(kind) }))
]

export function offerOffices(typed: string): Promise<Offered[]> {
  return Promise.resolve(matching(offices(), typed))
}

export async function offerAreas(typed: string): Promise<Offered[]> {
  return (await areasNamed(typed)).map(({ area, name, within }) => ({
    code: area,
    label: name,
    more: within
  }))
}
