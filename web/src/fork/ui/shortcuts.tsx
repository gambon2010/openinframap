// Fork: ? shows every keyboard shortcut in a window (ui/modal.tsx), as the
// modules list them (their `shortcuts`), by group, in the order they come.
import { t } from '../core/i18n.ts'
import type { Shortcut } from '../types.ts'
import { showModal } from './modal.tsx'

/** Keys that work everywhere (the map's own, the menus'). */
export function generalShortcuts(): Shortcut[] {
  const group = t('shortcuts.everywhere', 'Everywhere')
  return [
    { keys: '?', does: t('shortcuts.this-list', 'This list'), group },
    { keys: t('shortcuts.arrows', 'Arrows'), does: t('shortcuts.pan', 'Move the map'), group },
    { keys: '+ / −', does: t('shortcuts.zoom', 'Zoom in or out'), group },
    {
      keys: t('shortcuts.menu-key', 'Menu key, Shift+F10'),
      does: t('shortcuts.menu', 'The right-click menu of what has the focus'),
      group
    },
    { keys: 'Esc', does: t('shortcuts.escape', 'Close a menu or a window, stop a tool'), group }
  ]
}

/** ? (not while typing): the list. */
export function listShortcutsOnKey(e: KeyboardEvent, shortcuts: () => Shortcut[]) {
  if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey) return
  if ((e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable]')) return
  e.preventDefault()
  showShortcuts(shortcuts())
}

function showShortcuts(shortcuts: Shortcut[]) {
  showModal(t('shortcuts.title', 'Keyboard shortcuts'), () => <ShortcutsList shortcuts={shortcuts} />)
}

function ShortcutsList({ shortcuts }: { shortcuts: Shortcut[] }) {
  const groups = [...new Set(shortcuts.map((shortcut) => shortcut.group))]
  return groups.map((group) => (
    <section className="oim-shortcuts" key={group}>
      <h3>{group}</h3>
      <table>
        <tbody>
          {shortcuts
            .filter((shortcut) => shortcut.group === group)
            .map((shortcut) => (
              <tr key={shortcut.keys + shortcut.does}>
                <th>
                  <kbd>{shortcut.keys}</kbd>
                </th>
                <td>{shortcut.does}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </section>
  ))
}
