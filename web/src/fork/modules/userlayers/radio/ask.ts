// Fork: a question the backend takes a while to answer (web-backend/src/fork/radio/): asked
// again until it's ready; no longer asked for, the backend stops computing.
import { RADIO_URL } from '../../../config.ts'

const ASK_AGAIN_MS = 500
const NOT_FOUND = 404

export type Failure = 'no-terrain' | 'unreachable'
export type Answer<T> = { found: T } | { failed: Failure }

interface Waiting {
  /** Whether it's still wanted, asked before each request. */
  wanted?: () => boolean
  /** From 0 to 1. */
  onProgress?: (share: number) => void
}

/** The answer to `path`, once ready; null when it's no longer wanted. */
export async function askUntilReady<T extends object>(
  path: string,
  { wanted = () => true, onProgress }: Waiting = {}
): Promise<Answer<T> | null> {
  while (wanted()) {
    const said = await askOnce<T>(path)
    if (!('progress' in said)) return said
    onProgress?.(said.progress)
    await new Promise((resolve) => setTimeout(resolve, ASK_AGAIN_MS))
  }
  return null
}

async function askOnce<T extends object>(path: string): Promise<Answer<T> | { progress: number }> {
  try {
    const response = await fetch(`${RADIO_URL}/${path}`)
    if (response.status === NOT_FOUND) return { failed: 'no-terrain' }
    if (!response.ok) return { failed: 'unreachable' }
    const said = (await response.json()) as T | { progress: number }
    return 'progress' in said ? said : { found: said }
  } catch {
    // Offline, or the backend restarting: said, and asked again when next shown.
    return { failed: 'unreachable' }
  }
}
