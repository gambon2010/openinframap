// Fork: what an elected official is, by the register's file their mandate is in
// (web-backend search/elected.py, elected.py): for the search's line (modules/extra)
// and the cards (modules/details).
import { t } from './i18n.ts'

/** What a member is ("Municipal councillor"), for a mandate whose office doesn't say
 * (a councillor without one, a deputy). */
export function electedTitle(kind: string): string {
  switch (kind) {
    case 'epci':
      return t('elected.epci', 'Community councillor')
    case 'ca':
      return t('elected.ca', 'District councillor')
    case 'cd':
      return t('elected.cd', 'Departmental councillor')
    case 'cr':
      return t('elected.cr', 'Regional councillor')
    case 'ma':
      return t('elected.ma', 'Member of the assembly')
    case 'dep':
      return t('elected.dep', 'Deputy')
    case 'sen':
      return t('elected.sen', 'Senator')
    case 'rpe':
      return t('elected.rpe', 'Member of the European Parliament')
    case 'consfde':
      return t('elected.consfde', 'Consular councillor')
    case 'afe':
      return t('elected.afe', 'Member of the Assembly of French Citizens Abroad')
    default:
      return t('elected.cm', 'Municipal councillor')
  }
}

/** A list's share of the votes: "65.6%", "100%". */
export function votesText(percent: number): string {
  return `${Number(percent.toFixed(1))}%`
}
