// Fork: a component that shows a store (core/changes.ts) is drawn again after each of
// its changes.
import { useSyncExternalStore } from 'react'
import type { Changing } from '../../core/changes.ts'

/** Follows a store; returns its version (for a memo or an effect to depend on). */
export function useChanges(source: Changing): number {
  return useSyncExternalStore(source.onChange, () => source.version)
}
