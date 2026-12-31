// Fork: the places whose satellite images are kept, as the backend has them, and the area
// open in the panel. Asked again every few seconds while something downloads.
import { Changes } from '../../core/changes.ts'
import { t } from '../../core/i18n.ts'
import { type Place, type Places, Refused, askPlaces } from './backend.ts'
import { type Area, areaName } from './squares.ts'

const ASK_AGAIN_MS = 2000

export class SavedPlaces extends Changes {
  all: Place[] = []
  isWritable = true
  /** The area the panel is on, saved or not yet; null: the list. */
  area: Area | null = null
  /** Why the last request failed. */
  problem = ''
  private timer: number | undefined

  /** The place of the area the panel is on. */
  get open(): Place | undefined {
    return this.area ? this.of(this.area) : undefined
  }

  of(area: Area): Place | undefined {
    return this.all.find((place) => place.area === areaName(area))
  }

  goTo(area: Area | null) {
    this.area = area
    this.problem = ''
    this.notify()
  }

  async refresh() {
    window.clearTimeout(this.timer)
    try {
      this.take(await askPlaces())
    } catch {
      // The backend is out of reach: what was known stays, and a download is followed on.
      this.askAgainIfDownloading()
    }
  }

  /** Does something to them, then shows how they are; whether it could. */
  async change(request: () => Promise<unknown>): Promise<boolean> {
    this.problem = ''
    try {
      await request()
    } catch (error) {
      this.problem = problemText(error)
    }
    await this.refresh()
    this.notify()
    return !this.problem
  }

  private take({ places, writable }: Places) {
    this.all = places
    this.isWritable = writable
    this.askAgainIfDownloading()
    this.notify()
  }

  private askAgainIfDownloading() {
    if (this.all.some((place) => place.download?.running))
      this.timer = window.setTimeout(() => void this.refresh(), ASK_AGAIN_MS)
  }
}

/** A refusal's own words, else that the backend is out of reach. */
export function problemText(error: unknown): string {
  if (error instanceof Refused) return error.message
  return t('satellite-dates.no-answer', 'The app’s server doesn’t answer.')
}
