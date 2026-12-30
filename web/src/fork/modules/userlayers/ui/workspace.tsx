// Fork: the "My layers" workspace (docs/plans/my-layers-v3.md), opened by its button
// on the right. It puts together:
// - the sidebar in the left column (sidebar.tsx: the list of layers and items,
//   settings); the details panel below it shows the selected item's card
//   (inspector.tsx);
// - the toolbar at the top of the map (toolbar.tsx) and the symbol picker under it;
// - the hint at the bottom while a tool is in use (toast.tsx), the bar of the past
//   (timeline-bar.tsx), the bar of the items' dates (moment.tsx) and the banner while a
//   situation is shown (situations.tsx);
// - the keyboard shortcuts.
// What's shown and what may be changed is the store's view (state/view.ts). The
// components are drawn again at each of its updates: after any change of the store, the
// tools or the parts above.
import type { Map } from 'maplibre-gl'
import { Changes } from '../../../core/changes.ts'
import { t } from '../../../core/i18n.ts'
import { readText, writeText } from '../../../core/storage.ts'
import { tell } from '../../../ui/ask.tsx'
import type { MenuItem } from '../../../ui/context-menu.tsx'
import { PencilIcon } from '../../../ui/icons.tsx'
import { LEFT_ORDER, leftColumn } from '../../../ui/left-column.tsx'
import { MapButton, addMapButton } from '../../../ui/map-button.tsx'
import { slotIn } from '../../../ui/react/mount.tsx'
import { useChanges } from '../../../ui/react/use-changes.ts'
import { othersItems } from '../map/others.ts'
import type { Renderer } from '../map/render.ts'
import type { Tools } from '../map/tools.ts'
import type { UserFeature } from '../model/model.ts'
import { onlyThere } from '../model/period.ts'
import { Playback } from '../state/playback.ts'
import { Presence } from '../state/presence.ts'
import { Sender } from '../state/sender.ts'
import type { Store } from '../state/store.ts'
import { ToCheck } from '../state/to-check.ts'
import { ConflictWindow } from './conflicts.tsx'
import { ToCheckWindow } from './to-check.tsx'
import { DragBoxOutline } from './drag-box-outline.tsx'
import { Inspector } from './inspector.tsx'
import { offerCopy } from './lost.ts'
import { PingAway, Pings } from './pings.tsx'
import { ReplacedNotices } from './replaced-notices.tsx'
import { MomentBar, MomentChoice } from './moment.tsx'
import { outlinerActions } from './outliner/actions.ts'
import { freeName } from './outliner/editing.ts'
import { Outliner } from './outliner/outliner.ts'
import { Sidebar } from './sidebar.tsx'
import { SituationBanner, Situations } from './situations.tsx'
import { TimelineBar } from './timeline-bar.tsx'
import { Timeline } from './timeline.ts'
import { Toast } from './toast.tsx'
import { Toolbox } from './toolbox.ts'
import { TOOLS } from './toolbar-tools.ts'
import { Picker, Toolbar } from './toolbar.tsx'
import './userlayers.css'

const OPEN_KEY = 'oim-userlayers-open'

export class Workspace extends Changes {
  readonly playback = new Playback()
  readonly toolbox = new Toolbox(this)
  readonly situations = new Situations(this)
  readonly timeline = new Timeline(this)
  /** The moment the layers are shown at (the items' own dates). */
  readonly choice = new MomentChoice(this)
  readonly outliner: Outliner
  /** An item's right-click menu, given by index.tsx once the map's interactions exist
   * (map/item-menu.tsx). */
  itemMenu?: (feature: UserFeature, layerId: string) => MenuItem[]
  private readonly inspector = new Inspector(this)
  /** Sends the changes as they're made, or keeps them in a draft. */
  readonly sender: Sender
  /** Who else is there, and the places they point at. */
  readonly presence = new Presence()
  readonly pings: Pings
  /** What two computers changed without knowing of each other. */
  readonly toCheck = new ToCheck()
  /** What's being done ("Publishing"), shown on the Publish button. */
  busy = ''
  isOpen = false

  constructor(
    readonly map: Map,
    readonly store: Store,
    readonly tools: Tools,
    readonly renderer: Renderer
  ) {
    super()
    this.sender = new Sender(store)
    this.pings = new Pings(map, this.presence, () => this.isOpen)
    this.presence.onChange(() => this.showOthers())
    this.outliner = new Outliner(store, outlinerActions(this))
    store.onChange(() => {
      this.update()
      void offerCopy(store)
    })
    tools.onChange(() => this.update())
    this.toCheck.onChange(() => this.notify())
    document.addEventListener('keydown', (e) => this.keydown(e))
  }

  /** Its button, its sidebar and what it shows on the map; closed by default. */
  addToMap() {
    addMapButton(this.map, <WorkspaceButton ws={this} />)
    slotIn(this.map.getContainer(), <OnMap ws={this} />)
    // In the left column, above the details panel.
    leftColumn.add(<Sidebar ws={this} />, LEFT_ORDER.sidebar)
    // Shift + click selects several, Shift + drag draws a tool's box: the map's own
    // Shift + drag zoom, which would swallow them, stays off.
    this.map.boxZoom.disable()
    this.toggle(readText(OPEN_KEY) === '1')
  }

  toggle(open = !this.isOpen) {
    this.isOpen = open
    writeText(OPEN_KEY, open ? '1' : '0')
    if (!open) {
      this.timeline.close()
      this.choice.close()
      this.toolbox.closePicker()
      if (this.tools.tool.mode !== 'select') this.tools.setTool({ mode: 'select' })
    }
    this.update()
  }

  /** Whether the draft can be published now: changes in it, nothing else running, no
   * conflict left to settle, the present shown (not the history). */
  canPublish(): boolean {
    const { store, sender } = this
    const isFree = !this.busy && store.view.live && store.conflicts.length === 0
    return sender.draft && store.unsavedCount > 0 && isFree
  }

  /** Sends the draft to the others (Publish, Ctrl+S). */
  async publish() {
    if (!this.canPublish()) return
    await this.run(t('userlayers.publishing', 'Publishing'), async () => {
      const sent = await this.sender.publish()
      if (!sent && !this.store.conflicts.length)
        throw new Error(this.sender.trouble || t('userlayers.sending.offline', 'Offline'))
    })
  }

  /** Run a task with its name on the Publish button; an error is shown to the user. */
  async run(label: string, task: () => Promise<void>) {
    this.busy = label
    this.update()
    try {
      await task()
    } catch (e) {
      void tell(`${label}: ${(e as Error).message ?? e}`)
    } finally {
      this.busy = ''
      this.update()
    }
  }

  /** Everything drawn again from the store and the tools. */
  update() {
    this.inspector.sync()
    this.presence.tell(this.isOpen ? this.tools.selection() : null, (id) => this.store.layerOf(id))
    this.showOthers()
    this.notify()
  }

  /** What the others have selected, outlined on the map (not in the past, nor closed). */
  private showOthers() {
    const { store, presence } = this
    const shown = this.isOpen && store.view.live ? presence.people : []
    this.renderer.showOthers(othersItems(shown, onlyThere(store.layers, this.renderer.isThere), store.hidden))
  }

  /** Make a layer (in a folder), its name ready to type in the list. */
  newLayer(folder?: string) {
    // A name nobody uses yet, typed over in the list right away.
    const taken = [...this.store.layers.values()].map((layer) => layer.name)
    const name = freeName(t('userlayers.new-layer-name', 'New layer'), taken)
    const id = this.store.createLayer(name, folder)
    if (folder) this.store.personal.toggle('folded', folder, false)
    this.outliner.startEditing('layer', id)
  }

  private keydown(e: KeyboardEvent) {
    if (!this.isOpen || !this.store.view.live) return
    const mod = e.ctrlKey || e.metaKey
    // Ctrl+S, even while typing: publishes a draft, else nothing's left to save (the
    // browser would offer to save the page).
    if (mod && e.key.toLowerCase() === 's') {
      e.preventDefault()
      void this.publish()
      return
    }
    const target = e.target as HTMLElement
    if (target.closest('input, textarea, select, [contenteditable]')) return
    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      if (e.shiftKey) this.store.redo()
      else this.store.undo()
      return
    }
    if (mod && e.key.toLowerCase() === 'y') {
      e.preventDefault()
      this.store.redo()
      return
    }
    if (mod || e.altKey) return
    const tool = TOOLS.find(([, , key]) => key === e.key.toUpperCase())
    if (tool) {
      e.preventDefault()
      this.toolbox.choose(tool[0])
    }
  }
}

function WorkspaceButton({ ws }: { ws: Workspace }) {
  useChanges(ws)
  return (
    <MapButton
      className="oim-ul-control"
      title={t('userlayers.title', 'My layers')}
      pressed={ws.isOpen}
      onClick={() => ws.toggle()}
    >
      <PencilIcon />
    </MapButton>
  )
}

/** What My layers shows over the map. */
function OnMap({ ws }: { ws: Workspace }) {
  useChanges(ws)
  return (
    <>
      {ws.isOpen && <Toolbar ws={ws} />}
      {ws.isOpen && <Picker ws={ws} />}
      <TimelineBar ws={ws} />
      <MomentBar ws={ws} />
      <Toast tools={ws.tools} />
      <SituationBanner ws={ws} />
      <ConflictWindow store={ws.store} />
      {ws.isOpen && ws.store.view.live && !ws.store.conflicts.length && <ToCheckWindow ws={ws} />}
      <div className="oim-ul-notices" role="status">
        <ReplacedNotices ws={ws} />
        <PingAway pings={ws.pings} />
      </div>
      <DragBoxOutline box={ws.tools.dragBox} />
    </>
  )
}
