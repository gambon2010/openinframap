// Reads My layers' list as text and drops things on its rows, for its tests (list.test.tsx).
import { act, createEvent, fireEvent } from '@testing-library/react'
import { closeContextMenu } from '../../../../ui/context-menu.tsx'

/** What a row says: its own text (not its picture's or buttons'), and its state. */
function rowText(row: Element): string {
  const parts: string[] = []
  for (const child of row.children) {
    if (child.matches('button, .oim-ul-thumb, ul')) continue
    const text = child.textContent?.trim()
    if (text) parts.push(text)
  }
  const flags = [
    row.classList.contains('active') ? 'active' : '',
    row.classList.contains('oim-on') ? 'selected' : '',
    row.getAttribute('aria-expanded') === 'false' ? 'closed' : ''
  ].filter(Boolean)
  return parts.join(' | ') + (flags.length ? `  [${flags.join(', ')}]` : '')
}

/** The list as lines, indented by depth. */
export function describeList(list: Element): string[] {
  const lines: string[] = []
  const walk = (branch: Element, depth: number) => {
    for (const li of branch.children) {
      const header = li.querySelector(':scope > .oim-ul-folder-row, :scope > .oim-ul-layer-row')
      const hidden = li.classList.contains('hidden') ? '  [hidden]' : ''
      lines.push(
        '  '.repeat(depth) + (header ? rowText(header) + hidden : rowText(li) || li.textContent?.trim())
      )
      for (const sub of li.querySelectorAll(':scope > ul')) walk(sub, depth + 1)
    }
  }
  const tree = list.querySelector('.oim-ul-tree')
  if (tree) walk(tree, 0)
  else lines.push(list.textContent?.trim() ?? '')
  return lines
}

/** The right-click menu of a row: its entries' text. */
export function menuOf(row: Element): string[] {
  fireEvent.contextMenu(row)
  const menu = document.querySelector('.oim-context-menu')
  const entries = [...(menu?.querySelectorAll('h4, button, summary, hr') ?? [])].map((e) =>
    e.tagName === 'HR' ? '---' : (e.textContent?.trim() ?? '')
  )
  act(() => closeContextMenu())
  return entries
}

/** A drag carrying an item or a layer, dropped on a row (`clientY`: where on it; the
 * rows are at 0, without a height, here). */
export function drop(row: HTMLElement, type: 'item' | 'layer', id: string, clientY = 1) {
  const data = { [`application/x-oim-${type}`]: id }
  const dataTransfer = { types: Object.keys(data), getData: (each: string) => data[each] ?? '' }
  for (const kind of ['dragOver', 'drop'] as const) {
    const event = createEvent[kind](row)
    Object.defineProperties(event, { dataTransfer: { value: dataTransfer }, clientY: { value: clientY } })
    fireEvent(row, event)
  }
}
