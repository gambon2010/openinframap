// Fork: My layers' toolbar at the top of the map: the tools (keys V S A L R M P C),
// the layer new things go into, undo / redo, history and Save; the symbol picker
// opens under it, and pictures are picked from a file.
import { el } from 'redom'
import { t, tn } from '../../../core/i18n.ts'
import { Palette } from './palette.ts'
import { Pick, PaletteMode } from './palette.types.ts'
import { graphicsLibrary } from '../graphics/graphics.ts'
import { uploadImage } from '../state/api.ts'
import { action } from './buttons.ts'
import { toolIcon } from './tool-icons.ts'
import { askToConfirm, tell } from '../../../ui/ask.ts'
import { openContextMenuFor } from '../../../ui/context-menu.ts'
import { prepareImage } from './images.ts'
import type { Workspace } from './workspace.ts'
import {
  TOOLS,
  TOOL_GROUPS,
  TOOL_STARTS,
  ToolGroup,
  ToolStart,
  graphicStart,
  imageStart,
  symbolStart
} from './toolbar-tools.ts'

export class Toolbar {
  readonly el = el('.oim-ul-toolbar', { role: 'toolbar', 'aria-label': t('userlayers.title', 'My layers') })
  readonly picker: HTMLElement
  /** The picker open on symbols or graphics (null: closed). */
  paletteMode: PaletteMode | null = null
  readonly fileInput: HTMLInputElement
  private palette: Palette
  private ws: Workspace
  /** Each group's tool used last: its button does that one. */
  private lastInGroup = new Map<string, string>()

  constructor(ws: Workspace) {
    this.ws = ws
    this.palette = new Palette((pick) => void this.picked(pick), ws.store.personal)
    this.picker = el('.oim-ul-picker', this.palette.el)
    this.fileInput = el('input', {
      type: 'file',
      accept: 'image/png,image/jpeg,image/webp,image/svg+xml'
    }) as HTMLInputElement
    this.fileInput.style.display = 'none'
    this.fileInput.onchange = () => void this.pickedImage()
  }

  /** Close the symbol picker (another view, the workspace closed...). */
  closePicker() {
    this.paletteMode = null
  }

  private activeToolId(): string {
    const tool = this.ws.tools.tool
    if (this.paletteMode === 'symbols') return 'symbol'
    if (this.paletteMode === 'graphics') return 'graphic'
    if (tool.mode === 'place' && tool.properties.kind === 'measure') return 'measure-rings'
    if (tool.mode === 'place') return tool.properties.kind === 'symbol' ? 'symbol' : tool.properties.kind
    if (tool.mode === 'graphic') return 'graphic'
    if ((tool.mode === 'line' || tool.mode === 'area') && tool.properties?.kind === 'measure') {
      if (tool.properties.measure === 'sight') return 'measure-sight'
      return tool.mode === 'area' ? 'measure-area' : 'measure-distance'
    }
    return tool.mode
  }

  /** A tool chosen (its button, its key): started, or stopped if it was on. */
  chooseTool(id: string) {
    const group = TOOL_GROUPS.find((g) => g.tools.includes(id))
    if (group) this.lastInGroup.set(group.id, id)
    const again = this.activeToolId() === id && id !== 'select'
    this.paletteMode = null
    this.ws.tools.setTool({ mode: 'select' })
    if (!again) this.startTool(id)
    this.ws.update()
  }

  private startTool(id: string) {
    if (id === 'symbol' || id === 'graphic') {
      this.paletteMode = id === 'symbol' ? 'symbols' : 'graphics'
      void this.palette.open(this.paletteMode)
    } else if (id === 'image') {
      this.fileInput.click()
    } else if (TOOL_STARTS[id]) {
      this.start(TOOL_STARTS[id]())
    }
  }

  private start({ tool, hint }: ToolStart) {
    this.ws.tools.setTool(tool, hint)
  }

  /** A group's button: the tool used last in it (one click); a group of several has
   * a ▾ listing its other tools, with their keys (the shared context menu). */
  private groupButton(group: ToolGroup, active: string, live: boolean): HTMLElement {
    const shown = group.tools.includes(active) ? active : (this.lastInGroup.get(group.id) ?? group.tools[0])
    const [id, label, key] = TOOLS.find(([tool]) => tool === shown)!
    const name = t(`userlayers.tool.${id}`, label)
    const main = action(toolIcon(id), () => this.chooseTool(id), {
      title: `${name} (${key})`,
      active: active === id,
      className: 'oim-ul-tool-icon'
    })
    main.setAttribute('aria-pressed', String(active === id))
    main.setAttribute('aria-label', name)
    main.disabled = !live
    if (group.tools.length === 1) return main
    // No tooltip (asked): the arrow says what it does; its name for screen readers.
    const list = el('button.oim-ul-tool-more', '▾', {
      type: 'button',
      'aria-label': t(`userlayers.tool-group.${group.id}`, group.label),
      disabled: !live
    }) as HTMLButtonElement
    // The others in the group: the one on the button isn't listed again.
    const others = group.tools.filter((tool) => tool !== shown)
    list.onclick = () =>
      openContextMenuFor(
        list,
        others.map((tool) => {
          const [, toolLabel, toolKey] = TOOLS.find(([each]) => each === tool)!
          return {
            label: `${t(`userlayers.tool.${tool}`, toolLabel)}  (${toolKey})`,
            icon: toolIcon(tool, 16),
            run: () => this.chooseTool(tool)
          }
        })
      )
    return el('span.oim-ul-tool-group', main, list)
  }

  update() {
    const inPlayback = this.ws.store.view.mode === 'playback'
    this.el.classList.toggle('visible', this.ws.isOpen)
    this.picker.classList.toggle('visible', this.ws.isOpen && this.paletteMode !== null && !inPlayback)
    if (!this.ws.isOpen) return
    const active = this.activeToolId()
    const live = this.ws.store.view.live
    this.el.textContent = ''
    // What you do on the left; where it goes and keeping it on the right.
    this.el.append(
      el(
        '.oim-ul-toolbar-group',
        TOOL_GROUPS.map((group) => this.groupButton(group, active, live))
      ),
      el('.oim-ul-toolbar-group', ...this.undoRedoHistory(inPlayback)),
      el(
        '.oim-ul-toolbar-group.oim-ul-into',
        { title: t('userlayers.add-to', 'New items go into this layer') },
        toolIcon('into', 16),
        this.layerChoice(inPlayback)
      ),
      el('.oim-ul-toolbar-group', ...this.keepButtons(inPlayback))
    )
  }

  /** Where new items go: a layer (a locked one takes nothing new), or a new one. */
  private layerChoice(inPlayback: boolean): HTMLSelectElement {
    const { store } = this.ws
    const choice = el(
      'select.oim-ul-target',
      { title: t('userlayers.add-to', 'New items go into this layer'), disabled: inPlayback },
      [...store.layers.values()].map((l) =>
        el(
          'option',
          l.style.locked ? t('userlayers.locked-option', '{{name}} (locked)', { name: l.name }) : l.name,
          {
            value: l.id,
            selected: l.id === store.activeLayer,
            disabled: !store.view.canEdit(l)
          }
        )
      ),
      el('option', `+ ${t('userlayers.new-layer', 'New layer')}`, {
        value: '',
        selected: !store.layers.size
      })
    ) as HTMLSelectElement
    choice.onchange = () => {
      if (choice.value) {
        store.setActive(choice.value)
        return
      }
      this.ws.newLayer()
    }
    return choice
  }

  /** Undo, redo, and the history's playback (on or off). */
  private undoRedoHistory(inPlayback: boolean): HTMLElement[] {
    const { store, timeline } = this.ws
    const live = store.view.live
    const undo = action(toolIcon('undo'), () => store.undo(), {
      title: t('userlayers.undo', 'Undo (Ctrl+Z)'),
      disabled: !store.canUndo || !live,
      className: 'oim-ul-tool-icon'
    })
    const redo = action(toolIcon('redo'), () => store.redo(), {
      title: t('userlayers.redo', 'Redo (Ctrl+Shift+Z)'),
      disabled: !store.canRedo || !live,
      className: 'oim-ul-tool-icon'
    })
    const history = action(
      toolIcon('history'),
      () => (inPlayback ? timeline.close() : void timeline.open()),
      {
        title: inPlayback
          ? t('userlayers.history-exit', 'Back to now')
          : t('userlayers.history-open', 'Play back the history'),
        active: inPlayback,
        className: 'oim-ul-tool-icon'
      }
    )
    return [undo, redo, history]
  }

  /** Discard and Save, with how many changes are waiting. */
  private keepButtons(inPlayback: boolean): HTMLElement[] {
    const { store } = this.ws
    const pending = store.unsavedCount
    const busy = this.ws.busy
    const saveLabel =
      busy ||
      (pending
        ? t('userlayers.save-n', 'Save ({{count}})', { count: pending })
        : t('userlayers.saved', 'Saved'))
    const save = action(saveLabel, () => this.ws.save(), {
      primary: pending > 0,
      disabled: !this.ws.canSave(),
      title: store.conflicts.length
        ? tn(
            'userlayers.save-conflicts',
            'Resolve the conflict first',
            'Resolve the {{count}} conflicts first',
            store.conflicts.length
          )
        : t(
            'userlayers.save-title',
            'Send your changes to the database (Ctrl+S; they can then be played back)'
          )
    })
    const discard = action(t('userlayers.discard-button', 'Discard'), () => void this.discard(pending), {
      disabled: !pending || !!busy || inPlayback,
      title: t('userlayers.discard', 'Discard unsaved changes')
    })
    return [discard, save]
  }

  /** Forgets the unsaved changes, once the person says so (in the middle of the screen). */
  private async discard(pending: number) {
    const sure = await askToConfirm(
      t('userlayers.discard', 'Discard unsaved changes'),
      tn(
        'userlayers.discard-confirm',
        'Forget the unsaved change?',
        'Forget the {{count}} unsaved changes?',
        pending
      ),
      t('userlayers.discard-button', 'Discard')
    )
    if (!sure) return
    this.ws.tools.select(null)
    await this.ws.run(t('userlayers.discarding', 'Discarding'), () => this.ws.store.discard())
  }

  /** A symbol or graphic picked in the picker: its tool started. */
  private async picked(pick: Pick) {
    this.paletteMode = null
    this.ws.update()
    if (!pick.geometry) {
      this.start(symbolStart(pick.sidc, pick.name))
      return
    }
    const start = graphicStart(await graphicsLibrary(), pick.sidc, pick.name)
    if (!start) {
      void tell(t('userlayers.graphic-unsupported', '"{{name}}" can\'t be drawn yet.', { name: pick.name }))
      this.ws.update()
      return
    }
    this.start(start)
  }

  private async pickedImage() {
    const file = this.fileInput.files?.[0]
    this.fileInput.value = ''
    if (!file) return
    await this.ws.run(t('userlayers.uploading', 'Uploading the picture'), async () => {
      const { mime, data } = await prepareImage(file)
      const id = await uploadImage(file.name, mime, data)
      this.paletteMode = null
      this.start(imageStart(id))
    })
  }
}
