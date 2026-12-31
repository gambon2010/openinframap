import { act, fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test } from 'vitest'
import { askForPassword, askForText, askToConfirm, tell } from './ask.tsx'
import { type ShownModal, showModal } from './modal.tsx'

const ask = () => act(() => askToConfirmDelete())
let answer: Promise<boolean>
function askToConfirmDelete() {
  answer = askToConfirm('Delete layer', 'Delete "Units"?', 'Delete')
}
const click = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const backdrop = () => document.querySelector<HTMLElement>('.oim-modal-backdrop')

describe('a question before something that cannot be undone', () => {
  test('its main button says yes, and the window goes', async () => {
    ask()
    expect(screen.getByText('Delete "Units"?')).toBeTruthy()
    await click('Delete')
    expect(await answer).toBe(true)
    expect(backdrop()).toBeNull()
  })

  test('the main button has the focus: Enter says yes', async () => {
    ask()
    await userEvent.keyboard('{Enter}')
    expect(await answer).toBe(true)
  })

  test('Cancel says no', async () => {
    ask()
    await click('Cancel')
    expect(await answer).toBe(false)
  })

  test('its keys stay in it: the page behind hears none', async () => {
    const heard: string[] = []
    const listen = (event: KeyboardEvent) => heard.push(event.key)
    document.addEventListener('keydown', listen)
    ask()
    await userEvent.keyboard('{Delete}')
    act(() => (document.activeElement as HTMLElement).blur())
    await userEvent.keyboard('{Delete}{Escape}')
    document.removeEventListener('keydown', listen)
    expect(heard).toEqual([])
    expect(await answer).toBe(false)
  })

  test('closed with Escape: no', async () => {
    ask()
    await userEvent.keyboard('{Escape}')
    expect(await answer).toBe(false)
    expect(backdrop()).toBeNull()
  })

  test('closed by a click beside it: no; a click in it leaves it open', async () => {
    ask()
    await userEvent.click(screen.getByText('Delete "Units"?'))
    expect(backdrop()).not.toBeNull()
    await userEvent.click(backdrop()!)
    expect(await answer).toBe(false)
  })
})

describe('a text asked for', () => {
  test('the one given is selected, ready to be typed over; spaces around it go', async () => {
    let name!: Promise<string | null>
    act(() => {
      name = askForText('Save situation', 'Name', 'Situation 1')
    })
    expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe('Situation 1')
    await userEvent.keyboard('  Dawn  {Enter}')
    expect(await name).toBe('Dawn')
  })

  test('an empty one is nothing; so is Cancel', async () => {
    let name!: Promise<string | null>
    act(() => {
      name = askForText('Save situation', 'Name')
    })
    await click('OK')
    expect(await name).toBeNull()
    act(() => {
      name = askForText('Save situation', 'Name', 'Dawn')
    })
    await click('Cancel')
    expect(await name).toBeNull()
  })

  test('a password is hidden as it is typed', async () => {
    let password!: Promise<string | null>
    act(() => {
      password = askForPassword('New password', 'Password')
    })
    expect(screen.getByLabelText<HTMLInputElement>('Password').type).toBe('password')
    await userEvent.keyboard('hunter{Enter}')
    expect(await password).toBe('hunter')
  })
})

test('a message settles once closed', async () => {
  let closed = false
  let told!: Promise<unknown>
  act(() => {
    told = tell('Nothing to import').then(() => (closed = true))
  })
  expect(closed).toBe(false)
  await click('OK')
  await told
  expect(closed).toBe(true)
})

test('Escape closes the window in front, even when what had the focus is gone', async () => {
  const show = (title: string) => {
    let shown!: ShownModal
    act(() => void (shown = showModal(title, () => <p>{title}</p>)))
    return shown
  }
  const [behind, front] = [show('Behind'), show('In front')]
  await screen.findByText('In front', { selector: 'p' })
  ;(document.activeElement as HTMLElement).blur()
  fireEvent.keyDown(document.body, { key: 'Escape' })
  await act(() => front.closed)
  expect(screen.queryByText('In front')).toBeNull()
  expect(screen.queryAllByText('Behind')).not.toHaveLength(0)
  act(() => behind.close())
})
