import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { Changes } from '../../../core/changes.ts'
import type { SendingState } from '../state/sender.ts'
import { Sending } from './sending.tsx'
import type { Workspace } from './workspace.tsx'

function drawn({ draft = false, state = 'saved' as SendingState, pending = 0 } = {}) {
  const ws = {
    sender: Object.assign(new Changes(), { draft, state, trouble: '', setDraft: vi.fn() }),
    store: { unsavedCount: pending, conflicts: [], view: { live: true }, discard: vi.fn() },
    tools: { select: vi.fn() },
    busy: '',
    canPublish: () => draft && pending > 0,
    publish: vi.fn(),
    run: (_label: string, task: () => Promise<void>) => task()
  }
  render(<Sending ws={ws as unknown as Workspace} />)
  return ws
}
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
const answer = (name: string) =>
  userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name }))

test.each<[SendingState, number, string]>([
  ['saved', 0, 'Saved'],
  ['sending', 1, 'Sending…'],
  ['offline', 3, 'Offline: 3 changes waiting'],
  ['offline', 0, 'Offline'],
  ['conflict', 1, 'Waiting for your choice']
])('%s, %i waiting: "%s"', (state, pending, words) => {
  drawn({ state, pending })
  expect(screen.getByRole('status').textContent).toBe(words)
  expect(screen.queryByRole('button', { name: /Publish/ })).toBeNull()
})

test('a draft: Publish says how many; Discard asks first', async () => {
  const ws = drawn({ draft: true, state: 'draft', pending: 3 })
  await userEvent.click(button('Publish (3)'))
  expect(ws.publish).toHaveBeenCalledOnce()
  await userEvent.click(button('Discard'))
  expect(ws.store.discard).not.toHaveBeenCalled()
  await answer('Discard')
  expect(ws.store.discard).toHaveBeenCalledOnce()
})

test('ending a draft with changes in it: asked, as the others will see them', async () => {
  const ws = drawn({ draft: true, state: 'draft', pending: 2 })
  await userEvent.click(button('Draft'))
  await answer('Cancel')
  expect(ws.sender.setDraft).not.toHaveBeenCalled()
  await userEvent.click(button('Draft'))
  await answer('Publish')
  expect(ws.sender.setDraft).toHaveBeenCalledWith(false)
})

test('an empty draft: Publish and Discard off, ended at once', async () => {
  const ws = drawn({ draft: true, state: 'draft' })
  expect(button('Publish').disabled).toBe(true)
  expect(button('Discard').disabled).toBe(true)
  await userEvent.click(button('Draft'))
  expect(ws.sender.setDraft).toHaveBeenCalledWith(false)
})
