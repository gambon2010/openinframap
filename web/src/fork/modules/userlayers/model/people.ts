// Fork: how the others with My layers open are shown (docs/plans/archive/live-sync.md):
// each a colour, the same for everyone, and their initials.

/** Dark enough for white initials, none the selection's yellow (docs/STYLE.md). */
const COLOURS = ['#8e24aa', '#00796b', '#c43e00', '#c2185b', '#1565c0', '#6d4c41', '#6f6512', '#3949ab']

/** An account's colour, by its number. */
export function personColour(id: string): string {
  return COLOURS[Number(id) % COLOURS.length] ?? COLOURS[0]
}

/** "Alex Martin": AM; "alex": AL. */
export function initials(name: string): string {
  const words = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  const letters = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2)
  return letters.toUpperCase()
}
