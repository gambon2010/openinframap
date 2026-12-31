import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, test, vi } from 'vitest'
import { Programs, claudeCommand } from './programs.tsx'

const PROGRAM = {
  id: 7,
  name: 'Open WebUI',
  may_read: true,
  may_change: false,
  may_delete: false,
  last_used_at: null
}

function backend() {
  const asked: [method: string, url: string, body: unknown][] = []
  const answer = (url: string, method: string) => {
    if (method === 'POST') return { id: 7, key: 'oim_secret' }
    return url === '/auth/programs' ? { programs: [PROGRAM] } : { ok: true }
  }
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const method = init.method ?? 'GET'
    asked.push([method, url, init.body ? JSON.parse(String(init.body)) : undefined])
    return new Response(JSON.stringify(answer(url, method)))
  })
  return asked
}

async function shown() {
  const box = document.createElement('div')
  document.body.append(box)
  await act(async () => createRoot(box).render(<Programs />))
  return box
}

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

test('a right is given by its tick', async () => {
  const asked = backend()
  const box = await shown()
  const ticks = [...box.querySelectorAll<HTMLInputElement>('input[type=checkbox]')]
  expect(ticks.map((tick) => tick.checked)).toEqual([true, false, false])
  await act(async () => ticks[2].click())
  expect(asked).toContainEqual(['PATCH', '/auth/programs/7', { may_delete: true }])
})

test('a new program gets a key, shown with what to paste', async () => {
  const asked = backend()
  const box = await shown()
  expect(box.textContent).not.toContain('shown again')
  const name = box.querySelector<HTMLInputElement>('input[name=name]')!
  name.value = 'Claude Code'
  await act(async () => box.querySelector('form')!.requestSubmit())
  expect(asked).toContainEqual(['POST', '/auth/programs', { name: 'Claude Code' }])
  const lines = [...box.querySelectorAll<HTMLInputElement>('.oim-copy-line input')].map((line) => line.value)
  expect(lines[0]).toBe('oim_secret')
  expect(lines[2]).toBe(claudeCommand('oim_secret'))
})
