// Fork: how long to wait before asking a server that didn't answer again.
const FIRST_MS = 1000
const LONGEST_MS = 30_000

/** Twice as long after each failure in a row (`failures`: those before this one). */
export function retryDelay(failures: number): number {
  return Math.min(FIRST_MS * 2 ** failures, LONGEST_MS)
}
