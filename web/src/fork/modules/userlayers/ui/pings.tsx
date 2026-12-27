// Fork: "Look here": a place someone points at, flashing on the map for a while with
// their name; out of view, a line at the bottom of the map offers to go there.
import { type Map as MapLibreMap, Marker } from 'maplibre-gl'
import type { CSSProperties } from 'react'
import { Changes } from '../../../core/changes.ts'
import { t } from '../../../core/i18n.ts'
import type { PointedAt } from '../../../services/live.ts'
import { tell } from '../../../ui/ask.tsx'
import { elementOf } from '../../../ui/react/mount.tsx'
import { useChanges } from '../../../ui/react/use-changes.ts'
import { personColour } from '../model/people.ts'
import type { Presence } from '../state/presence.ts'

const FLASH_MS = 8000
/** The line about a place out of view stays longer: there's something to click. */
const LINE_MS = 15_000

export class Pings extends Changes {
  /** The last place pointed at out of view. */
  away: PointedAt | null = null
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(
    private readonly map: MapLibreMap,
    private readonly presence: Presence,
    isOpen: () => boolean
  ) {
    super()
    presence.onPoint = (point) => {
      if (isOpen()) this.show(point)
    }
  }

  /** Whether there's anyone to show a place to. */
  get possible(): boolean {
    return this.presence.people.length > 0
  }

  /** Shows the others a place, and you what they see. */
  async point(lon: number, lat: number) {
    try {
      await this.presence.pointAt(lon, lat)
      this.flash({ lon, lat }, t('userlayers.ping.you', 'You'), 'var(--oim-primary)')
    } catch (e) {
      void tell(`${t('userlayers.ping.send', 'Look here')}: ${(e as Error).message}`)
    }
  }

  private show(point: PointedAt) {
    this.flash(point, point.name, personColour(point.id))
    const isInView = this.map.getBounds().contains([point.lon, point.lat])
    this.setAway(isInView ? null : point)
  }

  goThere() {
    if (!this.away) return
    const { lon, lat, name, id } = this.away
    this.map.flyTo({ center: [lon, lat] })
    this.flash({ lon, lat }, name, personColour(id))
    this.setAway(null)
  }

  setAway(point: PointedAt | null) {
    clearTimeout(this.timer)
    this.away = point
    if (point) this.timer = setTimeout(() => this.setAway(null), LINE_MS)
    this.notify()
  }

  private flash({ lon, lat }: { lon: number; lat: number }, name: string, colour: string) {
    const element = elementOf(
      <div className="oim-ul-ping" style={{ '--oim-ping-colour': colour } as CSSProperties}>
        <i />
        <span>
          <b>{name}</b>
        </span>
      </div>
    )
    const marker = new Marker({ element }).setLngLat([lon, lat]).addTo(this.map)
    setTimeout(() => marker.remove(), FLASH_MS)
  }
}

/** "Alex points at a place out of view". */
export function PingAway({ pings }: { pings: Pings }) {
  useChanges(pings)
  if (!pings.away) return null
  const { name } = pings.away
  return (
    <div className="oim-ul-notice-line">
      <span>{t('userlayers.ping.away', '{{name}} points at a place out of view', { name })}</span>
      <button type="button" onClick={() => pings.goThere()}>
        {t('userlayers.ping.go', 'Go there')}
      </button>
      <button
        type="button"
        aria-label={t('userlayers.notice-close', 'Close')}
        onClick={() => pings.setAway(null)}
      >
        ×
      </button>
    </div>
  )
}
