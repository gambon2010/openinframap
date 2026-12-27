import { act, fireEvent, screen } from '@testing-library/react'
import type { Map } from 'maplibre-gl'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { dockPanel } from './dock.tsx'

let button: HTMLButtonElement

beforeEach(() => {
  document.body.innerHTML = '<button>Layers</button><div id="map"></div>'
  button = document.querySelector('button')!
  const container = document.querySelector<HTMLElement>('#map')!
  const map = { getContainer: () => container, on: () => undefined, off: () => undefined }
  act(() =>
    dockPanel(map as unknown as Map, button, ({ onClose }) => (
      <section aria-label="panel">
        <button onClick={onClose}>×</button>
      </section>
    ))
  )
})

const panel = () => screen.queryByLabelText('panel')

describe('the right-hand dock', () => {
  test('a click opens the panel, another closes it; the button says which', () => {
    expect(panel()).toBeNull()
    expect(button.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(button)
    expect(panel()).not.toBeNull()
    expect(button.classList.contains('oim-pressed')).toBe(true)
    expect(button.getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(button)
    expect(panel()).toBeNull()
    expect(button.classList.contains('oim-pressed')).toBe(false)
  })

  test('closed by its own ×: the button follows', () => {
    fireEvent.click(button)
    fireEvent.click(screen.getByText('×'))
    expect(panel()).toBeNull()
    expect(button.classList.contains('oim-pressed')).toBe(false)
  })

  test('opening another panel closes this one: they share the place', () => {
    const other = document.createElement('button')
    const container = document.querySelector<HTMLElement>('#map')!
    const map = { getContainer: () => container, on: () => undefined, off: () => undefined }
    act(() => void dockPanel(map as unknown as Map, other, () => <p>other</p>))
    fireEvent.click(button)
    fireEvent.click(other)
    expect(panel()).toBeNull()
    expect(screen.queryByText('other')).not.toBeNull()
    fireEvent.click(button)
    expect(panel()).not.toBeNull()
    expect(screen.queryByText('other')).toBeNull()
  })

  test("upstream's own click handler on the button doesn't run", () => {
    const upstream = vi.fn()
    button.onclick = upstream
    fireEvent.click(button)
    expect(upstream).not.toHaveBeenCalled()
  })

  test('the wheel scrolls the panel: it does not reach the map', () => {
    const wheel = vi.fn()
    document.querySelector('#map')!.addEventListener('wheel', wheel)
    fireEvent.click(button)
    fireEvent.wheel(panel()!)
    // React's handler stops it at the panel's own root, inside the map's container.
    expect(wheel).not.toHaveBeenCalled()
  })
})
