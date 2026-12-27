// Fork: ← and → for the bars at the bottom of the map (timeline.tsx, moment.tsx): the
// step before and the next.

/** Calls `step` with -1 or 1 while `isShown`, except when typing. */
export function onArrowKeys(isShown: () => boolean, step: (by: -1 | 1) => void) {
  const onKey = (e: KeyboardEvent) => {
    if (!isShown() || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
    if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return
    e.preventDefault()
    e.stopPropagation()
    step(e.key === 'ArrowLeft' ? -1 : 1)
  }
  // Before the map, which pans with the arrows.
  document.addEventListener('keydown', onKey, { capture: true })
}
