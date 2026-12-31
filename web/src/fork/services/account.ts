// Fork: whose account the page is open with, as the modules need it: its rights, and what
// the browser keeps for it alone (My layers' unsent changes, its settings).
import { loadOnce } from '../core/load-once.ts'
import { readText, writeText } from '../core/storage.ts'

const LAST_KEY = 'oim-account'

export interface Me {
  name: string
  is_admin: boolean
}

const askServer = loadOnce(async (): Promise<Me> => {
  const response = await fetch('/auth/me')
  if (!response.ok) throw new Error(response.statusText)
  const me = (await response.json()) as Me
  writeText(LAST_KEY, me.name)
  return me
})

/** Whoever is logged in; null when the server doesn't say (asked again the next time). */
export function whoAmI(): Promise<Me | null> {
  return askServer().catch(() => null)
}

/** The account the page was last open with in this browser: what's shown before the server
 * answers, or when it can't. */
export function lastAccount(): string {
  return readText(LAST_KEY) ?? ''
}

/** The account to keep things for. */
export async function accountName(): Promise<string> {
  return (await whoAmI())?.name ?? lastAccount()
}
