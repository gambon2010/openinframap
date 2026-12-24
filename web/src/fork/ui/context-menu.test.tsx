import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  type MenuItem,
  closeContextMenu,
  contextMenuHandlers,
  menuJustDismissed,
  openContextMenu
} from './context-menu.tsx'

const menu = () => screen.queryByRole('menu')
const open = (items: MenuItem[]) => act(() => openContextMenu(10, 10, items))

afterEach(() => {
  act(closeContextMenu)
  vi.useRealTimers()
})

describe('the right-click menu', () => {
  test('headings, lines and entries; an entry chosen runs and closes it', async () => {
    const run = vi.fn()
    open([{ heading: 'Layer' }, { label: 'Rename', run }, 'separator', { label: 'Delete', danger: true }])
    expect(screen.getByRole('heading', { name: 'Layer' })).toBeTruthy()
    expect(screen.getByRole('separator')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Delete' }).className).toBe('oim-menu-danger')
    await userEvent.click(screen.getByRole('button', { name: 'Rename' }))
    expect(run).toHaveBeenCalledOnce()
    expect(menu()).toBeNull()
  })

  test('a disabled entry does nothing', async () => {
    const run = vi.fn()
    open([{ label: 'Paste', disabled: true, run }])
    await userEvent.click(screen.getByRole('button', { name: 'Paste' }))
    expect(run).not.toHaveBeenCalled()
    expect(menu()).not.toBeNull()
  })

  test('one at a time', () => {
    open([{ label: 'First' }])
    open([{ label: 'Second' }])
    expect(screen.queryByText('First')).toBeNull()
    expect(screen.getByText('Second')).toBeTruthy()
  })

  test('Escape closes it, and goes no further', () => {
    const heard = vi.fn()
    document.body.addEventListener('keydown', heard)
    open([{ label: 'Rename' }])
    fireEvent.keyDown(screen.getByText('Rename'), { key: 'Escape' })
    expect(menu()).toBeNull()
    expect(heard).not.toHaveBeenCalled()
    document.body.removeEventListener('keydown', heard)
  })

  test('scrolling closes it', () => {
    open([{ label: 'Rename' }])
    fireEvent.scroll(document.body)
    expect(menu()).toBeNull()
  })

  test('a click elsewhere that closes the menu counts as only closing it, for a moment', () => {
    vi.useFakeTimers()
    open([{ label: 'Rename' }])
    expect(menuJustDismissed()).toBe(false)
    fireEvent.pointerDown(document.body)
    expect(menu()).toBeNull()
    expect(menuJustDismissed()).toBe(true)
    vi.advanceTimersByTime(1000)
    expect(menuJustDismissed()).toBe(false)
  })
})

describe("a row's own menu", () => {
  const row = () => {
    render(
      <div data-testid="row" tabIndex={0} {...contextMenuHandlers(() => [{ label: 'Rename' }])}>
        <input aria-label="name" />
      </div>
    )
    return screen.getByTestId('row')
  }

  test('on a right click, the Menu key and Shift+F10', () => {
    const element = row()
    fireEvent.contextMenu(element)
    expect(menu()).not.toBeNull()
    act(closeContextMenu)
    fireEvent.keyDown(element, { key: 'ContextMenu' })
    expect(menu()).not.toBeNull()
    act(closeContextMenu)
    fireEvent.keyDown(element, { key: 'F10', shiftKey: true })
    expect(menu()).not.toBeNull()
  })

  test("not from the keys typed in one of the row's fields", () => {
    row()
    fireEvent.keyDown(screen.getByLabelText('name'), { key: 'ContextMenu' })
    expect(menu()).toBeNull()
  })
})
