// Fork: the days with a satellite image of an area in a period, how each looks (its small
// picture and its clouds, asked a few at a time), and those chosen to be downloaded.
import { Changes } from '../../core/changes.ts'
import { type Look, type Pass, askLook, askPasses } from './backend.ts'
import { oneAMonth } from './days.ts'
import { problemText } from './places.ts'
import type { Area } from './squares.ts'

const LOOKS_AT_ONCE = 4
/** The whole 110 km image this cloudy: not looked at until the cloudy ones are shown. */
const SURELY_CLOUDY = 90

export class PassSearch extends Changes {
  /** The latest first; null: not asked yet. */
  passes: Pass[] | null = null
  readonly looks = new Map<string, Look>()
  readonly chosen = new Set<string>()
  searching = false
  problem = ''
  /** The cloudy ones, shown too. */
  withCloudy = false
  /** What to call a new place: its commune. */
  suggestedName = ''
  private waiting: string[] = []
  /** Being looked at now. */
  private underWay = 0
  /** Looked at, being so or waiting: none is asked twice. */
  private readonly asked = new Set<string>()
  private request = new AbortController()

  constructor(readonly area: Area) {
    super()
  }

  async search(first: string, last: string) {
    this.stop()
    const { signal } = (this.request = new AbortController())
    Object.assign(this, { passes: null, problem: '', searching: true, withCloudy: false })
    this.chosen.clear()
    this.looks.clear()
    this.asked.clear()
    this.notify()
    try {
      const { name, days } = await askPasses(this.area, first, last, signal)
      this.suggestedName ||= name ?? ''
      this.passes = days
      this.lookAt(days.filter(({ cloud }) => cloud < SURELY_CLOUDY))
    } catch (error) {
      if (signal.aborted) return
      this.problem = problemText(error)
    }
    this.searching = false
    this.notify()
  }

  /** Nothing more is asked (the panel is elsewhere). */
  stop() {
    this.request.abort()
    this.waiting = []
    this.underWay = 0
  }

  /** Those to choose from: the cloudy ones only when asked for. */
  get shown(): Pass[] {
    const passes = this.passes ?? []
    return this.withCloudy ? passes : passes.filter((pass) => !this.isCloudy(pass))
  }

  get cloudyCount(): number {
    return (this.passes ?? []).filter((pass) => this.isCloudy(pass)).length
  }

  /** Whether some are still being looked at. */
  get looking(): boolean {
    return this.waiting.length + this.underWay > 0
  }

  showCloudy() {
    this.withCloudy = true
    this.lookAt(this.passes ?? [])
    this.notify()
  }

  toggle(day: string) {
    if (!this.chosen.delete(day)) this.chosen.add(day)
    this.notify()
  }

  /** Those days in place of the ones chosen, without those already saved. */
  choose(days: string[], saved: string[]) {
    this.chosen.clear()
    for (const day of days) if (!saved.includes(day)) this.chosen.add(day)
    this.notify()
  }

  get clearDays(): string[] {
    return [...this.looks].filter(([, look]) => look.clearness === 'clear').map(([day]) => day)
  }

  get monthlyDays(): string[] {
    return oneAMonth(this.looks)
  }

  private isCloudy({ day, cloud }: Pass): boolean {
    const look = this.looks.get(day)
    return look ? look.clearness === 'cloudy' : cloud >= SURELY_CLOUDY
  }

  private lookAt(passes: Pass[]) {
    const isIdle = !this.looking
    for (const { day } of passes) {
      if (this.asked.has(day)) continue
      this.asked.add(day)
      this.waiting.push(day)
    }
    if (!isIdle) return
    const { signal } = this.request
    for (let at = 0; at < LOOKS_AT_ONCE; at++) void this.keepLooking(signal)
  }

  private async keepLooking(signal: AbortSignal) {
    let day: string | undefined
    while (!signal.aborted && (day = this.waiting.shift())) {
      this.underWay++
      try {
        this.looks.set(day, await askLook(this.area, day, signal))
      } catch (error) {
        if (signal.aborted) return
        this.problem = problemText(error)
      } finally {
        // (A search replaced meanwhile has its own count.)
        if (!signal.aborted) this.underWay--
      }
      this.notify()
    }
  }
}
