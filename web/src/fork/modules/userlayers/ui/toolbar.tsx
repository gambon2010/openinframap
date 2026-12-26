// Fork: My layers' toolbar at the top of the map: the tools (their keys: toolbar-tools.ts),
// the layer new things go into, undo / redo, history and Save; the symbol picker
// opens under it. What choosing a tool does: toolbox.ts.
import { useEffect, useRef } from 'react'
import { t, tn } from '../../../core/i18n.ts'
import { askToConfirm } from '../../../ui/ask.tsx'
import { type MenuItem, openContextMenuFor } from '../../../ui/context-menu.tsx'
import { ActionButton } from './buttons.tsx'
import { Palette } from './palette.tsx'
import { ToolIcon } from './tool-icons.tsx'
import { TOOLS, TOOL_GROUPS, type ToolGroup } from './toolbar-tools.ts'
import type { Workspace } from './workspace.tsx'

/** Icons smaller than a tool's: in a menu, beside the layer. */
const SMALL_ICON = 16

export function Toolbar({ ws }: { ws: Workspace }) {
  const bar = useHalfWidth(ws)
  // What you do on the left; where it goes and keeping it on the right.
  return (
    <div className="oim-ul-toolbar" role="toolbar" aria-label={t('userlayers.title', 'My layers')} ref={bar}>
      <div className="oim-ul-toolbar-group">
        {TOOL_GROUPS.map((group) => (
          <GroupButton key={group.id} ws={ws} group={group} />
        ))}
      </div>
      <div className="oim-ul-toolbar-group">
        <UndoRedoHistory ws={ws} />
      </div>
      <div
        className="oim-ul-toolbar-group oim-ul-into"
        title={t('userlayers.add-to', 'New items go into this layer')}
      >
        <ToolIcon id="into" size={SMALL_ICON} />
        <LayerChoice ws={ws} />
      </div>
      <div className="oim-ul-toolbar-group">
        <DiscardAndSave ws={ws} />
      </div>
    </div>
  )
}

/** The toolbar's half width given to the CSS, to keep it clear of the search box. */
function useHalfWidth(ws: Workspace) {
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const element = bar.current
    if (!element) return
    const measure = () =>
      ws.map
        .getContainer()
        .style.setProperty('--oim-ul-toolbar-half', `${Math.ceil(element.offsetWidth / 2)}px`)
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [ws])
  return bar
}

/** A tool's name and key. */
function toolNamed(id: string): { name: string; key: string } {
  const [, label, key] = TOOLS.find(([tool]) => tool === id)!
  return { name: t(`userlayers.tool.${id}`, label), key }
}

/** A group's button: the tool used last in it (one click); a group of several has
 * a ▾ listing its other tools, with their keys (the shared context menu). */
function GroupButton({ ws, group }: { ws: Workspace; group: ToolGroup }) {
  const { toolbox } = ws
  const shown = toolbox.shownIn(group)
  const active = toolbox.active === shown
  const { live } = ws.store.view
  const { name, key } = toolNamed(shown)
  const main = (
    <ActionButton
      className="oim-ul-tool-icon"
      title={`${name} (${key})`}
      aria-label={name}
      aria-pressed={active}
      active={active}
      disabled={!live}
      onClick={() => toolbox.choose(shown)}
    >
      <ToolIcon id={shown} />
    </ActionButton>
  )
  if (group.tools.length === 1) return main
  // The others in the group: the one on the button isn't listed again.
  const others = group.tools
    .filter((tool) => tool !== shown)
    .map((tool): MenuItem => {
      const other = toolNamed(tool)
      return {
        label: `${other.name}  (${other.key})`,
        icon: <ToolIcon id={tool} size={SMALL_ICON} />,
        run: () => toolbox.choose(tool)
      }
    })
  return (
    <span className="oim-ul-tool-group">
      {main}
      {/* No tooltip (asked): the arrow says what it does; its name for screen readers. */}
      <button
        type="button"
        className="oim-ul-tool-more"
        aria-label={t(`userlayers.tool-group.${group.id}`, group.label)}
        disabled={!live}
        onClick={(event) => openContextMenuFor(event.currentTarget, others)}
      >
        ▾
      </button>
    </span>
  )
}

/** Undo, redo, and the history's playback (on or off). */
function UndoRedoHistory({ ws }: { ws: Workspace }) {
  const { store, timeline } = ws
  const { live, mode } = store.view
  const inPlayback = mode === 'playback'
  return (
    <>
      <ActionButton
        className="oim-ul-tool-icon"
        title={t('userlayers.undo', 'Undo (Ctrl+Z)')}
        disabled={!store.canUndo || !live}
        onClick={() => store.undo()}
      >
        <ToolIcon id="undo" />
      </ActionButton>
      <ActionButton
        className="oim-ul-tool-icon"
        title={t('userlayers.redo', 'Redo (Ctrl+Shift+Z)')}
        disabled={!store.canRedo || !live}
        onClick={() => store.redo()}
      >
        <ToolIcon id="redo" />
      </ActionButton>
      <ActionButton
        className="oim-ul-tool-icon"
        title={
          inPlayback
            ? t('userlayers.history-exit', 'Back to now')
            : t('userlayers.history-open', 'Play back the history')
        }
        active={inPlayback}
        onClick={() => (inPlayback ? timeline.close() : void timeline.open())}
      >
        <ToolIcon id="history" />
      </ActionButton>
    </>
  )
}

/** Where new items go: a layer (a locked one takes nothing new), or a new one. */
function LayerChoice({ ws }: { ws: Workspace }) {
  const { store } = ws
  const choose = (id: string) => {
    if (id) store.setActive(id)
    else ws.newLayer()
  }
  return (
    <select
      className="oim-ul-target"
      title={t('userlayers.add-to', 'New items go into this layer')}
      disabled={store.view.mode === 'playback'}
      value={store.activeLayer ?? ''}
      onChange={(event) => choose(event.target.value)}
    >
      {[...store.layers.values()].map((layer) => (
        <option key={layer.id} value={layer.id} disabled={!store.view.canEdit(layer)}>
          {layer.style.locked
            ? t('userlayers.locked-option', '{{name}} (locked)', { name: layer.name })
            : layer.name}
        </option>
      ))}
      <option value="">{`+ ${t('userlayers.new-layer', 'New layer')}`}</option>
    </select>
  )
}

/** Discard and Save, with how many changes are waiting. */
function DiscardAndSave({ ws }: { ws: Workspace }) {
  const { store, busy } = ws
  const pending = store.unsavedCount
  const inPlayback = store.view.mode === 'playback'
  return (
    <>
      <ActionButton
        disabled={!pending || !!busy || inPlayback}
        title={t('userlayers.discard', 'Discard unsaved changes')}
        onClick={() => void discard(ws, pending)}
      >
        {t('userlayers.discard-button', 'Discard')}
      </ActionButton>
      <ActionButton
        primary={pending > 0}
        disabled={!ws.canSave()}
        title={saveTitle(store.conflicts.length)}
        onClick={() => ws.save()}
      >
        {busy || saveLabel(pending)}
      </ActionButton>
    </>
  )
}

function saveLabel(pending: number): string {
  if (!pending) return t('userlayers.saved', 'Saved')
  return t('userlayers.save-n', 'Save ({{count}})', { count: pending })
}

function saveTitle(conflicts: number): string {
  if (conflicts)
    return tn(
      'userlayers.save-conflicts',
      'Resolve the conflict first',
      'Resolve the {{count}} conflicts first',
      conflicts
    )
  return t(
    'userlayers.save-title',
    'Send your changes to the database (Ctrl+S; they can then be played back)'
  )
}

/** Forgets the unsaved changes, once the person says so (in the middle of the screen). */
async function discard(ws: Workspace, pending: number) {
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
  ws.tools.select(null)
  await ws.run(t('userlayers.discarding', 'Discarding'), () => ws.store.discard())
}

/** The symbol picker, under the toolbar while a symbol or a graphic is chosen. */
export function Picker({ ws }: { ws: Workspace }) {
  const { toolbox, store } = ws
  const mode = toolbox.paletteMode
  if (!mode || store.view.mode === 'playback') return null
  return (
    <div className="oim-ul-picker">
      <Palette
        key={mode}
        mode={mode}
        choices={toolbox.paletteChoices}
        onChoose={(choices) => toolbox.choosePalette(choices)}
        onPick={(pick) => void toolbox.picked(pick)}
        personal={store.personal}
        onPersonalChange={() => ws.update()}
      />
    </div>
  )
}
