// Fork: which of a place's saved days the map shows: going from one to another, playing
// them, comparing two. The bar: bar.tsx; the pictures on the map: picture.ts.
import { Changes } from '../../core/changes.ts'
import { clamp } from '../../core/math.ts'
import { onArrowKeys } from '../../ui/arrow-keys.ts'
import { onlyTimeBar } from '../../ui/time-bar.tsx'
import type { Place } from './backend.ts'
import { nearestDay } from './days.ts'

/** Each day is shown this long while playing. */
const MS_PER_DAY_SHOWN = 1200

/** Two days side by side: the other one on the left of a line. */
export interface Comparison {
  day: string
  /** Where the line is, from the place's west (0) to its east (1). */
  line: number
}

export class Timeline extends Changes {
  /** Whose days are shown; null: none, the bar is closed. */
  place: Place | null = null
  day = ''
  comparison: Comparison | null = null
  /** A new place: opened with its first day. */
  private expected: number | null = null
  private timer: number | undefined

  constructor() {
    super()
    onArrowKeys(
      () => this.place !== null,
      (by) => this.step(by)
    )
  }

  get days(): string[] {
    return this.place?.days ?? []
  }

  get playing(): boolean {
    return this.timer !== undefined
  }

  /** On the latest day, if it has any. */
  open(place: Place) {
    const latest = place.days.at(-1)
    if (!latest) return this.close()
    if (this.place?.id === place.id) return
    onlyTimeBar(this)
    this.stop()
    this.expected = null
    Object.assign(this, { place, day: latest, comparison: null })
    this.notify()
  }

  // An arrow: also how another bar closes this one.
  close = () => {
    if (!this.place) return
    this.stop()
    this.place = null
    this.notify()
  }

  openOnceSaved(id: number) {
    this.expected = id
  }

  /** The place as it is now: days downloaded or deleted since. */
  update(places: Place[]) {
    const expected = places.find(({ id, days }) => id === this.expected && days.length)
    if (expected) return this.open(expected)
    if (!this.place) return
    const now = places.find(({ id }) => id === this.place!.id)
    if (!now?.days.length) return this.close()
    if (now.name === this.place.name && now.days.join() === this.place.days.join()) return
    this.place = now
    if (!now.days.includes(this.day)) this.day = now.days.at(-1)!
    if (this.comparison && !now.days.includes(this.comparison.day)) this.comparison = null
    this.notify()
  }

  goTo(day: string) {
    this.stop()
    this.show(day)
  }

  /** To the saved day nearest to a moment of the slider. */
  goToTime(time: number) {
    this.goTo(nearestDay(this.days, time))
  }

  step(by: -1 | 1) {
    this.goTo(this.beside(by) ?? this.day)
  }

  togglePlaying() {
    if (this.playing) {
      this.stop()
      this.notify()
      return
    }
    this.timer = window.setInterval(() => this.playStep(), MS_PER_DAY_SHOWN)
    // At the end: from the start again.
    this.show(this.beside(1) ?? this.days[0])
  }

  /** The day after, to have its picture ready. */
  get next(): string | undefined {
    return this.beside(1)
  }

  /** Beside another day; null: no longer. */
  compareWith(day: string | null) {
    this.comparison = day ? { day, line: this.comparison?.line ?? 0.5 } : null
    this.notify()
  }

  moveLine(line: number) {
    if (!this.comparison) return
    this.comparison = { ...this.comparison, line: clamp(line, 0, 1) }
    this.notify()
  }

  private playStep() {
    const next = this.beside(1)
    if (!next) this.stop()
    this.show(next ?? this.day)
  }

  private beside(by: -1 | 1): string | undefined {
    return this.days[this.days.indexOf(this.day) + by]
  }

  private stop() {
    window.clearInterval(this.timer)
    this.timer = undefined
  }

  private show(day: string) {
    this.day = day
    this.notify()
  }
}
