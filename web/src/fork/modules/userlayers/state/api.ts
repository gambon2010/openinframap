// Fork: "My layers" backend calls (web-backend/src/fork/userdata/). Relative
// URLs: the dev server proxies /userdata to the backend (vite.config.ts), which
// keeps the requests same-origin (the backend only allows GET across origins).
import { Change, SavedChange } from '../model/model.ts'
import type { Everything, LayerSharing, News, Situation } from './api.types.ts'

const BASE = '/userdata'

/** The answers that trying again wouldn't change. */
const REFUSALS = new Set([400, 403, 404, 409])

interface Refusal {
  error: string
  /** The place of the change refused. */
  change?: number
  /** What someone else saved meanwhile. */
  conflicts?: string[]
}

async function json<T>(response: Response): Promise<T> {
  if (!response.ok) {
    // The backend's errors are plain text ("That layer doesn't exist (any more)").
    const detail = (await response.text().catch(() => '')) || response.statusText
    throw new Error(detail)
  }
  return response.json() as Promise<T>
}

export async function loadAll(): Promise<Everything> {
  return json(await fetch(BASE))
}

export async function loadNews(since: number): Promise<News> {
  return json(await fetch(`${BASE}/changes?since=${since}`))
}

/** Not sent: someone else saved some of these items meanwhile. */
export class StaleError extends Error {
  constructor(readonly items: string[]) {
    super('Changed by someone else meanwhile')
  }
}

/** Refused for good (access taken away, layer deleted): the change that was, by its place. */
export class RefusedError extends Error {
  constructor(
    message: string,
    readonly place: number
  ) {
    super(message)
  }
}

/** Send changes with the versions they started from (bases: "feature:<id>" -> version);
 * gives what's new since the change `since`, these included. */
export async function saveChanges(
  changes: Change[],
  bases: Record<string, number>,
  since: number
): Promise<News> {
  const response = await fetch(`${BASE}/save`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ changes, bases, since })
  })
  if (REFUSALS.has(response.status)) {
    const { error, change, conflicts } = (await response.json()) as Refusal
    if (conflicts) throw new StaleError(conflicts)
    throw new RefusedError(error, change ?? 0)
  }
  return json(response)
}

export async function loadHistory(): Promise<SavedChange[]> {
  return (await json<{ changes: SavedChange[] }>(await fetch(`${BASE}/history`))).changes
}

export async function uploadImage(name: string, mime: string, base64: string): Promise<string> {
  const result = await json<{ id: string }>(
    await fetch(`${BASE}/images`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, mime, data: base64 })
    })
  )
  return result.id
}

export function imageUrl(id: string): string {
  return `${BASE}/images/${id}`
}

export async function listSituations(): Promise<Situation[]> {
  return (await json<{ situations: Situation[] }>(await fetch(`${BASE}/situations`))).situations
}

/** A situation covering these layers (only those who can see them all see it). */
export async function createSituation(name: string, layers: string[]): Promise<Situation> {
  return json(
    await fetch(`${BASE}/situations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, layers })
    })
  )
}

export async function layerSharing(layerId: string): Promise<LayerSharing> {
  return json(await fetch(`${BASE}/layers/${layerId}/access`))
}

export async function shareLayer(
  layerId: string,
  userId: number,
  level: 'view' | 'modify' | null
): Promise<LayerSharing> {
  return json(
    await fetch(`${BASE}/layers/${layerId}/access`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: userId, level })
    })
  )
}

export async function deleteSituation(id: number): Promise<void> {
  await json(await fetch(`${BASE}/situations/${id}`, { method: 'DELETE' }))
}

async function post(path: string, body: unknown): Promise<void> {
  const response = await fetch(`${BASE}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    // Still sent when the page closes.
    keepalive: true
  })
  if (!response.ok) throw new Error((await response.text().catch(() => '')) || response.statusText)
}

/** This page has My layers open, with this selected (null: closed). */
export function sayHere(page: string, selected: { layer: string; item: string }[] | null): Promise<void> {
  return post('presence', { page, selected })
}

/** "Look here", to those you share a layer with. */
export function sendPoint(lon: number, lat: number): Promise<void> {
  return post('point', { lon, lat })
}
