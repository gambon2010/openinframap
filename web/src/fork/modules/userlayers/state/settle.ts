// Fork: what becomes of a conflict (docs/plans/archive/live-sync.md, "Two at once on the
// same field"). Live, the last one sent wins: you both see it change, and can talk or do
// it again. What waited (a draft, offline) is asked about: you couldn't see theirs when
// you made yours.
import type { Change } from '../model/model.ts'
import { type Conflict, changeKey } from './reconcile.ts'

/** Two changes this close are made live, at once. */
export const AT_ONCE_MS = 10_000

export interface Settled {
  /** Yours, to send. */
  pending: Change[]
  /** To ask about. */
  asked: Conflict[]
  /** What they deleted while you changed it: it stays deleted. */
  deleted: Conflict[]
}

export function settle(conflicts: Conflict[], pending: Change[], now = Date.now()): Settled {
  const made = new Map(pending.map((change) => [changeKey(change), Date.parse(change.made_at)]))
  const waited = ({ key }: Conflict) => now - (made.get(key) ?? 0) > AT_ONCE_MS
  const asked = conflicts.filter(waited)
  const deleted = conflicts.filter((conflict) => !waited(conflict) && conflict.mine && !conflict.theirs)
  const dropped = new Set(deleted.map(({ key }) => key))
  return { pending: pending.filter((change) => !dropped.has(changeKey(change))), asked, deleted }
}
