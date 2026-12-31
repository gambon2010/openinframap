// Fork: live updates from the backend (web-backend/src/fork/userdata/events.py,
// Server-Sent Events): one connection per page, opened by the first listener. After a
// disconnection the browser connects again by itself, but gives up for good on an answer
// other than 200 (the backend starting again): then it's opened anew, here. `ready` says
// each time where the server is, so what was missed is asked for.
import { retryDelay } from '../core/retry.ts'

/** Someone else with My layers open, who shares a layer with you. */
export interface Person {
  /** Their account's. */
  id: string
  name: string
  /** What they've selected, in the layers you both see. */
  selected: { layer: string; item: string }[]
}

/** A place someone points at. */
export interface PointedAt {
  id: string
  name: string
  lon: number
  lat: number
}

/** What can be heard, and what comes with it. */
interface Live {
  /** Connected (again): the server can be reached. */
  ready: { last: number }
  /** My layers you can see were changed, up to the log's change `last`. */
  changes: { last: number }
  /** What you can see changed. */
  access: Record<string, never>
  /** Who else is there now. */
  people: { people: Person[] }
  point: PointedAt
}

type Listener<K extends keyof Live> = (data: Live[K]) => void
type Heard = (event: Event) => void

const listeners: [kind: keyof Live, heard: Heard][] = []
let source: EventSource | undefined
let failures = 0

function open() {
  const opened = new EventSource('/userdata/events')
  source = opened
  for (const [kind, heard] of listeners) opened.addEventListener(kind, heard)
  opened.addEventListener('ready', () => (failures = 0))
  opened.addEventListener('error', () => {
    if (opened.readyState === EventSource.CLOSED) setTimeout(open, retryDelay(failures++))
  })
}

/** Call `listener` each time something of that kind happens. */
export function onLive<K extends keyof Live>(kind: K, listener: Listener<K>) {
  if (typeof EventSource === 'undefined') return
  const heard = (event: Event) => listener(JSON.parse((event as MessageEvent<string>).data))
  listeners.push([kind, heard])
  if (source) source.addEventListener(kind, heard)
  else open()
}
