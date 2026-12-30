// Fork: a note's sign (model/notes.ts): a sheet of paper with lines of writing. Drawn
// once, as SVG: on the map, in the list, in the key (ui/note-badge.tsx).

const PAPER = '#fff3b0'
const INK = '#5a4a00'

export function noteSvg(size = 16): string {
  const sheet = `<path d="M7 5h13l6 6v16H7z" fill="${PAPER}" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/>`
  const writing = `<path d="M11.5 14h10 M11.5 18h10 M11.5 22h6" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32">${sheet}${writing}</svg>`
}
