import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test, vi } from 'vitest'
import type { Map } from 'maplibre-gl'
import { Changes } from '../../core/changes.ts'
import { useCommitted } from './committed.ts'
import { PlainElement, elementOf, mapControl, slotIn } from './mount.tsx'
import { useChanges } from './use-changes.ts'

class Counter extends Changes {
  value = 0
  add() {
    this.value++
    this.notify()
  }
}

describe('a store shown', () => {
  function Shown({ counter }: { counter: Counter }) {
    useChanges(counter)
    return <p>{counter.value}</p>
  }

  test('drawn again after each change made in place', () => {
    const counter = new Counter()
    const { container } = render(<Shown counter={counter} />)
    act(() => counter.add())
    act(() => counter.add())
    expect(container.textContent).toBe('2')
  })

  test('taken off the page: it follows no more', () => {
    const counter = new Counter()
    const stopped = vi.fn()
    const onChange = counter.onChange
    counter.onChange = (listener) => {
      const stop = onChange(listener)
      return () => {
        stopped()
        stop()
      }
    }
    render(<Shown counter={counter} />).unmount()
    expect(stopped).toHaveBeenCalledOnce()
  })
})

describe('React among plain elements', () => {
  test('a node drawn at the end of an element, there at once, and taken off', () => {
    const parent = document.createElement('div')
    parent.append(document.createElement('hr'))
    let remove = () => {}
    act(() => {
      remove = slotIn(parent, <button>Go</button>)
      expect(parent.textContent).toBe('Go')
    })
    act(() => remove())
    expect(parent.innerHTML).toBe('<hr>')
  })

  test('a control: its box, drawn when the map takes it', () => {
    const control = mapControl(<button>3D</button>, 'buttons')
    let box: HTMLElement | undefined
    act(() => {
      box = control.onAdd({} as Map)
    })
    expect(box?.className).toBe('maplibregl-ctrl maplibregl-ctrl-group')
    expect(box?.textContent).toBe('3D')
  })

  test("an element for upstream's code: the node's own, without a holder", () => {
    let row: HTMLElement | undefined
    act(() => {
      row = elementOf(<h3>Type</h3>)
    })
    expect(row?.outerHTML).toBe('<h3>Type</h3>')
  })

  test("upstream's element shown in React, then another", () => {
    const first = document.createElement('p')
    first.textContent = 'first'
    const second = document.createElement('p')
    second.textContent = 'second'
    const { container, rerender } = render(<PlainElement element={first} />)
    expect(container.textContent).toBe('first')
    rerender(<PlainElement element={second} />)
    expect(container.textContent).toBe('second')
  })
})

describe('a field whose value counts once given', () => {
  function Field({ value, given }: { value: string; given: (text: string) => void }) {
    const ref = useCommitted<HTMLInputElement>(value, given)
    return <input defaultValue={value} ref={ref} />
  }

  test('not at each key: when it is left', async () => {
    const given = vi.fn()
    render(<Field value="" given={given} />)
    await userEvent.type(screen.getByRole('textbox'), 'Alpha')
    expect(given).not.toHaveBeenCalled()
    await userEvent.tab()
    expect(given.mock.calls.map(([text]) => text)).toEqual(['Alpha'])
  })

  test('shows a value changed elsewhere, and keeps what is typed otherwise', () => {
    const { rerender } = render(<Field value="old" given={() => {}} />)
    const input = screen.getByRole<HTMLInputElement>('textbox')
    fireEvent.input(input, { target: { value: 'typing' } })
    rerender(<Field value="old" given={() => {}} />)
    expect(input.value).toBe('typing')
    rerender(<Field value="new" given={() => {}} />)
    expect(input.value).toBe('new')
  })
})
