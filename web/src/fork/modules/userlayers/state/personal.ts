// Fork: what's personal in My layers (docs/plans/archive/sync.md, phase 5): each layer's
// folder, the layers hidden from the map, those open and the folders and groups of
// items folded in the list, folders made but still empty, the layer you draw into, your favourite and
// recently used symbols. Kept for the account on the server (GET / PUT
// /userdata/settings/userlayers), so it follows you to any computer, and in this
// browser (to show it at once, and when the server can't be reached), each account's
// apart. What the
// account doesn't have yet is filled in empty.
import { Changes } from '../../../core/changes.ts'
import { readJson, writeJson } from '../../../core/storage.ts'
import { accountName, lastAccount } from '../../../services/account.ts'
import { measurePrefs } from '../../../services/measure-prefs.ts'

const URL = '/userdata/settings/userlayers'
const KEY = 'oim-userlayers-personal'
const MAX_RECENT = 12
const SEND_AFTER_MS = 500

interface Personal {
  /** A layer's folder for you (null or absent: in none). */
  folders: Record<string, string | null>
  hidden: string[]
  /** Layers showing their items in the list. */
  expanded: string[]
  /** Folders folded to one line. */
  folded: string[]
  /** Groups of a layer's items folded in the list ("<layer id>/<group>", ui/outliner/groups.ts). */
  foldedGroups: string[]
  /** Folders made with "New folder" that no layer is in yet. */
  empty: string[]
  /** The layer new items go into ("Draw into this layer"). */
  active: string | null
  /** Catalogue codes (model/catalogue.ts) starred, and the last picked (most recent first). */
  favourites: string[]
  recent: string[]
  /** The layers' order in the list, top first (also how they're drawn: the top one on
   * top). Layers not in it (new ones) come first, newest first. */
  order: string[]
  /** Measuring (services/measure-prefs.ts): bearings from which north; new rings' distances (m). */
  north?: 'true' | 'magnetic' | 'grid'
  radii?: number[]
}

function empty(): Personal {
  return {
    folders: {},
    hidden: [],
    expanded: [],
    folded: [],
    foldedGroups: [],
    empty: [],
    active: null,
    favourites: [],
    recent: [],
    order: []
  }
}

/** A stored value, with any key missing filled in. */
export function complete(value: Partial<Personal> | null | undefined): Personal {
  return { ...empty(), ...(value ?? {}) }
}

/** Your settings; its listeners are told when they come from your account. */
export class PersonalSettings extends Changes {
  private account = lastAccount()
  data = this.kept()
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor() {
    super()
    // The page is closing: a change made just before still goes to the server.
    if (typeof window !== 'undefined') window.addEventListener('pagehide', () => this.sendWaiting(true))
  }

  /** What this browser keeps for the account. */
  private kept(): Personal {
    return complete(readJson<Partial<Personal> | null>(`${KEY}:${this.account}`, null))
  }

  /** Your settings from the server (the first time: this browser's, sent there). */
  async load() {
    const account = await accountName()
    if (account !== this.account) {
      this.account = account
      this.data = this.kept()
    }
    try {
      const response = await fetch(URL)
      if (!response.ok) return
      const { value } = (await response.json()) as { value: Partial<Personal> | null }
      this.data = complete(value ?? this.data)
      if (!value || Object.keys(empty()).some((key) => !(key in value))) this.save()
      this.keep()
      this.notify()
    } catch {
      // Offline: this browser's copy.
    }
  }

  private keep() {
    writeJson(`${KEY}:${this.account}`, this.data)
  }

  /** Remember a change: in this browser at once, on the server a moment later. */
  save() {
    this.keep()
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.sendWaiting(), SEND_AFTER_MS)
  }

  private sendWaiting(closing = false) {
    if (this.timer === undefined) return
    clearTimeout(this.timer)
    this.timer = undefined
    void fetch(URL, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(this.data),
      // Sent even as the page closes; not always, as browsers take 64 kB at most this way.
      keepalive: closing
    }).catch(() => undefined)
  }

  /** A layer's folder for you. */
  folderOf(layer: { id: string }): string | null {
    return this.data.folders[layer.id] ?? null
  }

  setFolder(layerId: string, folder: string | null) {
    this.data.folders[layerId] = folder?.trim() || null
    if (folder) this.data.empty = this.data.empty.filter((f) => f !== folder)
    this.save()
  }

  setOrder(ids: string[]) {
    this.data.order = ids
    this.save()
  }

  setActive(layerId: string | null) {
    if (this.data.active === layerId) return
    this.data.active = layerId
    this.save()
  }

  /** Star or unstar a symbol. */
  toggleFavourite(code: string) {
    this.toggle('favourites', code, !this.data.favourites.includes(code))
  }

  /** Remember a symbol picked, most recent first. */
  rememberRecent(code: string) {
    this.data.recent = [code, ...this.data.recent.filter((c) => c !== code)].slice(0, MAX_RECENT)
    this.save()
  }

  /** Add or take out a value of one of the lists. */
  toggle(
    list: 'hidden' | 'expanded' | 'folded' | 'foldedGroups' | 'empty' | 'favourites',
    value: string,
    on: boolean
  ) {
    const set = new Set(this.data[list])
    if (on) set.add(value)
    else set.delete(value)
    this.data[list] = [...set]
    this.save()
  }

  /** Your measuring preferences (the north, range rings' distances: the measuring
   * tools' service) kept with your account: set from it now and when it changes on
   * the server, saved to it when changed here (settings, a ring's card). */
  keepMeasurePrefs() {
    const takeMine = () => {
      const { north, radii } = this.data
      measurePrefs.set({ ...(north ? { north } : {}), ...(radii?.length ? { radii } : {}) })
    }
    takeMine()
    this.onChange(takeMine)
    measurePrefs.onChange(() => {
      const { north, radii } = measurePrefs
      if (this.data.north === north && JSON.stringify(this.data.radii) === JSON.stringify(radii)) return
      this.data.north = north
      this.data.radii = radii
      this.save()
    })
  }
}
