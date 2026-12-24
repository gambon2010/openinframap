// Fork: My layers' list (index.tsx): what it keeps while it's shown and hidden: the
// search, the filters, the name being typed, the last item clicked. Folders, the order,
// open layers and folded folders are yours (state/personal.ts).
import type { UserLayer } from '../../model/model.ts'
import type { PersonalSettings } from '../../state/personal.ts'
import type { Store } from '../../state/store.ts'
import { startEditing } from './editing.ts'
import type { Editing, Filter, OutlinerActions } from './types.ts'

export class Outliner {
  query = ''
  readonly filters = new Set<Filter>()
  /** The filter chips are showing (Filter). */
  filtersOpen = false
  editing: Editing | null = null
  /** Layers showing all their items, not only the first ITEMS_SHOWN. */
  readonly showAll = new Set<string>()
  /** The item clicked last without Shift: where a Shift-click range starts. */
  anchor: string | null = null
  /** While a layer is dragged, the place to drop it out of its folder shows. */
  draggingLayer = false

  constructor(
    readonly store: Store,
    readonly actions: OutlinerActions
  ) {}

  get personal(): PersonalSettings {
    return this.store.personal
  }

  /** A situation's layers, shown read-only instead of the live ones (state/view.ts). */
  get past(): Map<string, UserLayer> | null {
    return this.store.view.past
  }

  get searching(): boolean {
    return Boolean(this.query.trim()) || this.filters.size > 0
  }

  folderOf(layer: UserLayer): string | null {
    return this.personal.folderOf(layer)
  }

  /** Start typing a layer's or folder's name in place. */
  startEditing(kind: Editing['kind'], id: string) {
    startEditing(this, kind, id)
  }

  /** An item clicked: a Shift-click range starts there. */
  setAnchor(itemId: string) {
    this.anchor = itemId
  }

  /** A layer's drag starts or ends. */
  setDragging(dragging: boolean) {
    this.change(() => (this.draggingLayer = dragging))
  }

  /** Changes something it keeps, and shows it. */
  change(change: () => void) {
    change()
    this.actions.update()
  }
}
