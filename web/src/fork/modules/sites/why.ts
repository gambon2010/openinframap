// Fork: what a military site's kind comes from, for its details: the reason written when
// it was set by hand (schema/fork/site-overrides*.sql), else the rule that gave it
// (schema/fork/sites.sql, military_basis). A test (scripts/tests/test_site_rules.py)
// checks every code of theirs has its words here.
import { t } from '../../core/i18n.ts'

/** What a site may be, its kind not confirmed (site-overrides-likely.sql). */
export function siteNote(note: string): string {
  const listed: Record<string, string> = {
    ammunition_depot: t('sites.note.ammunition-depot', 'Perhaps an ammunition depot (not confirmed)')
  }
  return listed[note] ?? note
}

/** The rule that gave a site its kind, in words. */
export function basisLabel(basis: string): string {
  const listed: Record<string, string> = {
    name: t('sites.basis.name', 'From its name in OpenStreetMap'),
    tags: t('sites.basis.tags', 'From its tags in OpenStreetMap'),
    inside: t('sites.basis.inside', 'From the military sites inside it'),
    around: t('sites.basis.around', 'From the military site around it'),
    tower: t('sites.basis.tower', 'From the radio or radar mast in it'),
    neighbour: t('sites.basis.neighbour', 'From the named military site beside it'),
    disused_works: t('sites.basis.disused-works', 'From the disused works in it or touching it'),
    size: t('sites.basis.size', 'From its size'),
    unknown: t('sites.basis.unknown', 'OpenStreetMap only says it is military')
  }
  return listed[basis] ?? basis
}
