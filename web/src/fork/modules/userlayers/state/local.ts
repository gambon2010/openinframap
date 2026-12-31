// Fork: what My layers keeps in this browser: the unsent changes (so a reload or
// crash doesn't lose them) and what they started from (the hidden layers and
// folders are personal.ts); each account's apart: whoever logs in next neither sees
// nor sends them.
//
// The unsent changes go in IndexedDB, which has room for big imported files
// (localStorage holds about 5 MB per site). Where there's no IndexedDB, localStorage. When
// they can't be kept (storage full or blocked, a private window), `trouble` says
// why and the page warns: they last only until the page closes.
import { Change } from '../model/model.ts'
import { accountName } from '../../../services/account.ts'
import type { Bases } from './reconcile.ts'

const PENDING_KEY = 'oim-userlayers-pending'
const BASES_KEY = 'oim-userlayers-bases'

export interface Kept {
  pending: Change[]
  bases: Bases
}

/** The keys an account's are kept under. */
interface Keys {
  pending: string
  bases: string
}

interface Backend {
  load(keys: Keys): Promise<Kept>
  /** Keep both (the newest wins; a backend may wait a moment to group writes). */
  save(keys: Keys, kept: Kept): Promise<void>
  /** Write what's waiting now (the page is closing). */
  flush(): void
}

// --- localStorage: synchronous, small ---------------------------------------------

function readStorage<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(key)
    return value ? (JSON.parse(value) as T) : fallback
  } catch {
    return fallback
  }
}

const storageBackend: Backend = {
  load: async (keys) => ({ pending: readStorage(keys.pending, []), bases: readStorage(keys.bases, {}) }),
  save: async (keys, { pending, bases }) => {
    // Throws when full or blocked: the caller reports it.
    localStorage.setItem(keys.pending, JSON.stringify(pending))
    localStorage.setItem(keys.bases, JSON.stringify(bases))
  },
  flush: () => undefined
}

// --- IndexedDB: asynchronous, big -------------------------------------------------

const DB = 'oim-userlayers'
const STORE = 'kept'

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
}

function openDb(): Promise<IDBDatabase> {
  const open = indexedDB.open(DB, 1)
  open.onupgradeneeded = () => open.result.createObjectStore(STORE)
  return request(open)
}

/** What was kept before the accounts were told apart, once: whoever opens the page first, as
 * before, or it would be lost. */
async function takeUnowned(db: IDBDatabase): Promise<Kept> {
  const store = db.transaction(STORE, 'readwrite').objectStore(STORE)
  const [pending, bases] = await Promise.all([
    request(store.get(PENDING_KEY)) as Promise<Change[] | undefined>,
    request(store.get(BASES_KEY)) as Promise<Bases | undefined>
  ])
  store.delete(PENDING_KEY)
  store.delete(BASES_KEY)
  return { pending: pending ?? [], bases: bases ?? {} }
}

function idbBackend(): Backend {
  let db: Promise<IDBDatabase> | undefined
  const database = () => (db ??= openDb())
  let waiting: { keys: Keys; kept: Kept } | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let done: { resolve: () => void; reject: (e: unknown) => void }[] = []

  const write = async () => {
    clearTimeout(timer)
    const asked = waiting
    const promises = done
    waiting = null
    done = []
    if (!asked) return
    const { keys, kept } = asked
    try {
      const tx = (await database()).transaction(STORE, 'readwrite')
      tx.objectStore(STORE).put(kept.pending, keys.pending)
      tx.objectStore(STORE).put(kept.bases, keys.bases)
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve()
        tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('not kept'))
      })
      promises.forEach((p) => p.resolve())
    } catch (e) {
      promises.forEach((p) => p.reject(e))
    }
  }

  return {
    async load(keys) {
      const store = (await database()).transaction(STORE).objectStore(STORE)
      const [pending, bases] = await Promise.all([
        request(store.get(keys.pending)) as Promise<Change[] | undefined>,
        request(store.get(keys.bases)) as Promise<Bases | undefined>
      ])
      if (pending !== undefined) return { pending, bases: bases ?? {} }
      return takeUnowned(await database())
    },
    // Edits come quickly (dragging, typing): written a moment after the last one.
    save(keys, kept) {
      waiting = { keys, kept }
      clearTimeout(timer)
      timer = setTimeout(() => void write(), 300)
      return new Promise((resolve, reject) => done.push({ resolve, reject }))
    },
    flush: () => void write()
  }
}

// ---------------------------------------------------------------------------------

const backend: Backend = typeof indexedDB !== 'undefined' ? idbBackend() : storageBackend

let current: Kept = { pending: [], bases: {} }
// Nothing is written before what was kept has been read (load(), which says whose): an edit
// made meanwhile would overwrite it. The store writes everything once it has merged them.
let keys: Keys | undefined
const troubleListeners: (() => void)[] = []

function keep() {
  if (!keys) return
  backend.save(keys, current).then(
    () => setTrouble(null),
    (e: unknown) => setTrouble(String((e as Error)?.name ?? e))
  )
}

function setTrouble(value: string | null) {
  if (local.trouble === value) return
  local.trouble = value
  for (const listener of troubleListeners) listener()
}

// The page is closing: write what's waiting.
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => backend.flush())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') backend.flush()
  })
}

export const local = {
  /** The unsent changes and their bases, as kept (once, when the page opens).
   * Until then nothing is written: the caller merges what it has with these and
   * sets them again. */
  async load(): Promise<Kept> {
    let kept: Kept = { pending: [], bases: {} }
    const account = await accountName()
    const theirs = { pending: `${PENDING_KEY}:${account}`, bases: `${BASES_KEY}:${account}` }
    try {
      kept = await backend.load(theirs)
    } catch (e) {
      setTrouble(String((e as Error)?.name ?? e))
    }
    keys = theirs
    return kept
  },
  setPending(pending: Change[]) {
    current = { ...current, pending }
    keep()
  },
  // How what the unsent changes touch was when they started (reconcile.ts).
  setBases(bases: Bases) {
    current = { ...current, bases }
    keep()
  },
  /** Why the unsent changes can't be kept in this browser (null: they are). */
  trouble: null as string | null,
  onTrouble(listener: () => void) {
    troubleListeners.push(listener)
  }
}
