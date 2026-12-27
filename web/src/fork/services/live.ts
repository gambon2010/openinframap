// Fork: live updates from the backend (web-backend/src/fork/userdata/events.py,
// Server-Sent Events): one connection per page, opened by the first listener. The
// browser reconnects by itself after a disconnection, and the backend then says
// what was missed.

/** What can be heard, and what comes with it. */
interface Live {
  /** Connected (again): the server can be reached. */
  ready: { last: number }
  /** My layers you can see were changed, up to the log's change `last`. */
  changes: { last: number }
  /** What you can see changed. */
  access: Record<string, never>
}

type Listener<K extends keyof Live> = (data: Live[K]) => void

let source: EventSource | undefined

/** Call `listener` each time something of that kind happens. */
export function onLive<K extends keyof Live>(kind: K, listener: Listener<K>) {
  if (typeof EventSource === 'undefined') return
  source ??= new EventSource('/userdata/events')
  source.addEventListener(kind, (event) => listener(JSON.parse((event as MessageEvent<string>).data)))
}
