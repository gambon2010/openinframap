// Fork: one tooltip for the whole page, instead of the browser's (a `title` waits for
// the pointer to rest, often doesn't show, and looks like nothing else here). Any
// element with a title, the fork's, upstream's or MapLibre's, gets it: the title
// moves to data-tip when the pointer first comes (so the browser's doesn't show
// too), and an icon-only button keeps it as its aria-label. Shown after a short
// pause (at once when going from one to the next), below the element or above when
// there's no room, kept on screen; hidden on a click, a key, a scroll or the wheel.
// Also on keyboard focus. Not for touch.
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { clamp } from '../core/math.ts'
import { slotIn } from './react/mount.tsx'
import './tooltip.css'

const DELAY = 350
/** Going from one element to the next within this: shown at once. */
const FOLLOW = 400
const GAP = 6
const EDGE = 8

/** Where a tooltip goes: centred below its element, or above if it doesn't fit; on screen. */
export function placeTip(
  target: { left: number; top: number; right: number; bottom: number },
  tip: { width: number; height: number },
  viewport: { width: number; height: number }
): { left: number; top: number } {
  const centre = (target.left + target.right) / 2
  const left = clamp(centre - tip.width / 2, EDGE, viewport.width - EDGE - tip.width)
  const below = target.bottom + GAP
  const top =
    below + tip.height <= viewport.height - EDGE ? below : Math.max(EDGE, target.top - GAP - tip.height)
  return { left: Math.max(EDGE, left), top }
}

/** The element whose tooltip a point is over (its title taken over), if any. */
export function tipTarget(el: Element | null): HTMLElement | null {
  const target = el?.closest<HTMLElement>('[title], [data-tip]') ?? null
  if (target?.hasAttribute('title')) {
    const text = target.getAttribute('title') ?? ''
    target.removeAttribute('title')
    if (text) {
      target.dataset.tip = text
      // An icon-only control: the title was its name for screen readers.
      if (!target.hasAttribute('aria-label') && !target.textContent?.trim())
        target.setAttribute('aria-label', text)
    }
  }
  return target?.dataset.tip ? target : null
}

/** Says which element's tooltip is to show (after its pause), or none. */
class TipTimer {
  private current: HTMLElement | null = null
  private timer = 0
  private shown = false
  private hiddenAt = 0

  constructor(private readonly show: (target: HTMLElement | null) => void) {}

  over(target: HTMLElement | null, now = false) {
    if (target === this.current) return
    this.hide()
    this.current = target
    if (!target) return
    const soon = now || Date.now() - this.hiddenAt < FOLLOW
    this.timer = window.setTimeout(() => this.appear(target), soon ? 0 : DELAY)
  }

  /** Shown again only after leaving and coming back. */
  hide() {
    window.clearTimeout(this.timer)
    this.current = null
    if (!this.shown) return
    this.shown = false
    this.hiddenAt = Date.now()
    this.show(null)
  }

  private appear(target: HTMLElement) {
    if (!target.isConnected || !target.dataset.tip) return
    this.shown = true
    this.show(target)
  }
}

/** Follows the pointer and the focus over the whole page; returns what stops it. */
function followPointer(timer: TipTimer): () => void {
  const stop = new AbortController()
  const { signal } = stop
  let pending = false
  // From where the pointer is (disabled buttons send no pointer events of their own).
  const moved = (e: PointerEvent) => {
    if (e.pointerType === 'touch' || pending) return
    pending = true
    requestAnimationFrame(() => {
      pending = false
      timer.over(tipTarget(document.elementFromPoint(e.clientX, e.clientY)))
    })
  }
  const focused = (e: FocusEvent) => {
    const target = e.target as HTMLElement
    if (target.matches?.(':focus-visible')) timer.over(tipTarget(target), true)
  }
  document.addEventListener('pointermove', moved, { passive: true, signal })
  document.addEventListener('pointerleave', () => timer.over(null), { signal })
  for (const type of ['pointerdown', 'keydown', 'wheel', 'scroll'])
    document.addEventListener(type, () => timer.hide(), { capture: true, passive: true, signal })
  document.addEventListener('focusin', focused, { signal })
  document.addEventListener('focusout', () => timer.over(null), { signal })
  return () => {
    stop.abort()
    timer.hide()
  }
}

export function Tooltip() {
  const [target, setTarget] = useState<HTMLElement | null>(null)
  const tip = useRef<HTMLDivElement>(null)
  useEffect(() => followPointer(new TipTimer(setTarget)), [])
  // Placed once its size is known.
  useLayoutEffect(() => {
    const element = tip.current
    if (!element || !target) return
    const place = placeTip(
      target.getBoundingClientRect(),
      { width: element.offsetWidth, height: element.offsetHeight },
      { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight }
    )
    element.style.left = `${place.left}px`
    element.style.top = `${place.top}px`
  }, [target])
  if (!target) return null
  return (
    <div className="oim-tooltip" role="tooltip" ref={tip}>
      {target.dataset.tip}
    </div>
  )
}

/** fork/index.ts: the page's tooltip. */
export function installTooltip() {
  slotIn(document.body, <Tooltip />)
}
