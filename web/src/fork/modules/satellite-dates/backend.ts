// Fork: what the satellite dates ask the backend (web-backend/src/fork/satellite_dates/).
import { BACKEND_BASE_URL } from '../../config.ts'
import { t } from '../../core/i18n.ts'
import { type Area, areaName } from './squares.ts'

const BASE = `${BACKEND_BASE_URL}/satellite-dates`

/** Why a download stopped, or a day of it wasn't had. */
export type Trouble = 'offline' | 'none' | 'disk'

export interface Download {
  running: boolean
  done: number
  total: number
  trouble: Trouble | null
}

/** A place whose images are kept, shared by every account. Days: "2026-12-11". */
export interface Place {
  id: number
  name: string
  area: string
  /** Those here, the oldest first. */
  days: string[]
  /** Chosen, not downloaded (stopped, or cut). */
  missing: string[]
  bytes: number
  may_delete: boolean
  download: Download | null
}

export interface Places {
  /** Whether anything can be downloaded (not when the app runs from a drive). */
  writable: boolean
  places: Place[]
}

/** A day Sentinel-2 passed over, and the clouds of the whole 110 km image, in per cent. */
export interface Pass {
  day: string
  cloud: number
}

export interface PassesFound {
  /** The commune in the middle. */
  name: string | null
  days: Pass[]
}

export type Clearness = 'clear' | 'partly' | 'cloudy'

/** How a day looks over an area: clouds by the mask and by the picture, in per cent. */
export interface Look {
  clearness: Clearness
  masked: number
  white: number
  covered: number
}

/** A request the backend refused or couldn't answer, its message for the person. */
export class Refused extends Error {}

function refusal(status: number): string {
  if (status === 502)
    return t(
      'satellite-dates.offline',
      'The satellite images can’t be reached: this needs the internet. What’s saved still shows.'
    )
  if (status === 403)
    return t(
      'satellite-dates.not-yours',
      'Only whoever added this place, or an administrator, can delete its images.'
    )
  if (status === 409) return t('satellite-dates.read-only', 'Nothing can be downloaded here: it’s read only.')
  return t('satellite-dates.failed', 'That failed ({{status}}).', { status })
}

async function ask(path: string, options?: RequestInit): Promise<Response> {
  const response = await fetch(`${BASE}/${path}`, options)
  if (!response.ok) throw new Refused(refusal(response.status))
  return response
}

const sending = (method: string, body: object): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
})

export const askPlaces = async (): Promise<Places> => (await ask('places')).json()

export async function askPasses(
  area: Area,
  first: string,
  last: string,
  signal: AbortSignal
): Promise<PassesFound> {
  const asked = new URLSearchParams({ area: areaName(area), first, last })
  return (await ask(`passes?${asked}`, { signal })).json()
}

export const askLook = async (area: Area, day: string, signal: AbortSignal): Promise<Look> =>
  (await ask(`looks/${areaName(area)}/${day}`, { signal })).json()

export const addPlace = async (name: string, area: Area, days: string[]): Promise<{ id: number }> =>
  (await ask('places', sending('POST', { name, area: areaName(area), days }))).json()

export const addDays = (id: number, days: string[]) => ask(`places/${id}/days`, sending('POST', { days }))
export const renamePlace = (id: number, name: string) => ask(`places/${id}`, sending('PATCH', { name }))
export const deletePlace = (id: number) => ask(`places/${id}`, { method: 'DELETE' })
export const deleteDay = (id: number, day: string) => ask(`places/${id}/days/${day}`, { method: 'DELETE' })
export const stopDownload = (id: number) => ask(`places/${id}/download`, { method: 'DELETE' })

export const lookPicture = (area: Area, day: string) => `${BASE}/looks/${areaName(area)}/${day}.webp`
export const squarePicture = (x: number, y: number, day: string) => `${BASE}/squares/${x}/${y}/${day}.webp`
