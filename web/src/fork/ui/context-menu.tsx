// Fork: one right-click menu for the whole app's lists (My layers' layers and
// folders): it opens where it's asked, inside the window, and closes on a click
// elsewhere, Escape, scrolling or choosing an entry. Entries are buttons; an entry
// with a submenu is a <details> (opens in place). Keyboard: the arrows move between
// entries, and openContextMenuFor(row) opens it under a row (the Menu key, Shift+F10).
import {
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef
} from 'react'
import { clamp } from '../core/math.ts'
import { type Unmount, slotIn } from './react/mount.tsx'
import './context-menu.css'

export interface MenuEntry {
  label: string
  /** A line icon before the label (ui/icons.tsx's style). */
  icon?: ReactNode
  run?: () => void
  /** Shown greyed out. */
  disabled?: boolean
  /** A submenu instead of an action. */
  entries?: MenuEntry[]
  /** Drawn in red: deleting. */
  danger?: boolean
}

/** A heading, a line between groups, or an entry. */
export type MenuItem = MenuEntry | 'separator' | { heading: string }

/** Room kept between the menu and the window's edges. */
const EDGE = 4
/** Where a menu opened from the keyboard starts, from its row's left. */
const ROW_INDENT = 16
// When a click elsewhere last closed the menu: that click was only to close it.
const DISMISS_MS = 500
let dismissedAt = -Infinity
let removeMenu: Unmount | null = null

export function closeContextMenu() {
  const remove = removeMenu
  removeMenu = null
  remove?.()
}

/** Whether the click just made only closed a right-click menu. */
export function menuJustDismissed(): boolean {
  return performance.now() - dismissedAt < DISMISS_MS
}

/** Open the menu at x, y (the window's pixels). */
export function openContextMenu(x: number, y: number, items: MenuItem[]) {
  closeContextMenu()
  removeMenu = slotIn(document.body, <ContextMenu x={x} y={y} items={items} />)
}

/** Open the menu under an element (from the keyboard, a button). */
export function openContextMenuFor(target: Element, items: MenuItem[]) {
  const box = target.getBoundingClientRect()
  openContextMenu(box.left + ROW_INDENT, box.bottom, items)
}

/** A row's right-click menu (and the Menu key / Shift+F10): what to do on each event;
 * the items are made when it opens, so they're up to date. */
export function contextMenuHandlers(items: () => MenuItem[]) {
  return {
    onContextMenu: (event: MouseEvent) => {
      event.preventDefault()
      event.stopPropagation()
      openContextMenu(event.clientX, event.clientY, items())
    },
    onKeyDown: (event: KeyboardEvent) => {
      if (event.target !== event.currentTarget) return
      if (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) {
        event.preventDefault()
        openContextMenuFor(event.currentTarget, items())
      }
    }
  }
}

/** The menu's entries that can be chosen (not in a closed submenu). */
function choices(menu: HTMLElement): HTMLElement[] {
  const entries = [...menu.querySelectorAll<HTMLElement>('button:not([disabled]), summary')]
  return entries.filter((entry) => entry.offsetParent !== null)
}

function moveFocus(menu: HTMLElement, by: 1 | -1) {
  const entries = choices(menu)
  const at = entries.indexOf(document.activeElement as HTMLElement)
  entries[(at + by + entries.length) % entries.length]?.focus()
}

/** The menu at x, y, moved left or up when it would run off the window. */
function placeInside(menu: HTMLElement, x: number, y: number) {
  const box = menu.getBoundingClientRect()
  menu.style.left = `${clamp(x, EDGE, Math.max(EDGE, window.innerWidth - box.width - EDGE))}px`
  menu.style.top = `${clamp(y, EDGE, Math.max(EDGE, window.innerHeight - box.height - EDGE))}px`
}

function ContextMenu({ x, y, items }: { x: number; y: number; items: MenuItem[] }) {
  const menu = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = menu.current
    if (!element) return
    placeInside(element, x, y)
    // Again when a submenu opens in it.
    const resized = new ResizeObserver(() => placeInside(element, x, y))
    resized.observe(element)
    element.querySelector<HTMLElement>('button:not([disabled]), summary')?.focus()
    return () => resized.disconnect()
  }, [x, y])
  useCloseElsewhere(menu)
  return (
    <div className="oim-context-menu" role="menu" ref={menu}>
      {items.map((item, at) => (
        <Item key={at} item={item} />
      ))}
    </div>
  )
}

/** Closes the menu on a click elsewhere, Escape, scrolling (the row moves away from
 * its menu) or leaving the window; the arrows move in it. */
function useCloseElsewhere(menu: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const outside = (event: Event) => {
      if (menu.current?.contains(event.target as Node)) return
      closeContextMenu()
      dismissedAt = performance.now()
    }
    const keys = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        closeContextMenu()
      } else if (menu.current && event.key === 'ArrowDown') moveFocus(menu.current, 1)
      else if (menu.current && event.key === 'ArrowUp') moveFocus(menu.current, -1)
      else return
      event.preventDefault()
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', keys, true)
    document.addEventListener('scroll', closeContextMenu, true)
    window.addEventListener('blur', closeContextMenu)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', keys, true)
      document.removeEventListener('scroll', closeContextMenu, true)
      window.removeEventListener('blur', closeContextMenu)
    }
  }, [menu])
}

function Item({ item }: { item: MenuItem }) {
  if (item === 'separator') return <hr />
  if ('heading' in item) return <h4>{item.heading}</h4>
  return <Entry entry={item} />
}

function Entry({ entry }: { entry: MenuEntry }) {
  if (entry.entries) {
    return (
      <details className="oim-menu-sub">
        <summary>
          {entry.icon}
          {entry.label}
        </summary>
        {entry.entries.map((inner, at) => (
          <Entry key={at} entry={inner} />
        ))}
      </details>
    )
  }
  const choose = () => {
    closeContextMenu()
    entry.run?.()
  }
  return (
    <button
      type="button"
      className={entry.danger ? 'oim-menu-danger' : undefined}
      disabled={entry.disabled}
      onClick={choose}
    >
      {entry.icon}
      {entry.label}
    </button>
  )
}
