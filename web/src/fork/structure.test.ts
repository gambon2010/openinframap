// The fork's folder rules (docs/FORK_ARCHITECTURE.md):
// - modules/<name>/ may import core/, ui/, services/, the root files and its own
//   files, never another module;
// - ui/ imports only core/, services/ and the root files (types.ts, config.ts);
// - services/ (shared state, registries) imports only core/ and the root files;
// - core/ imports nothing else of the fork;
// - upstream files import only fork/index.ts, fork/types.ts and fork/config.ts;
// - what's on screen is React: no element is built by hand.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, normalize, relative } from 'node:path'
import { expect, test } from 'vitest'

const SRC = 'src'
const FORK = 'src/fork'

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return files(path)
    return /\.tsx?$/.test(name) && !name.endsWith('.d.ts') ? [path] : []
  })
}

/** A test, or what only tests use (fake-map.ts, test-setup.ts). */
const isForTests = (file: string) => /\.test\.tsx?$|\/(fake|test)-[^/]+$/.test(file)

/** The fork's code, without its tests. */
const sources = () => files(FORK).filter((file) => !isForTests(file))

/** The fork files a file imports (relative imports only), as paths from src/fork. */
function forkImports(file: string): string[] {
  const text = readFileSync(file, 'utf8')
  return [...text.matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)]
    .map((m) => normalize(join(dirname(file), m[1])))
    .filter((path) => path.startsWith(FORK + '/'))
    .map((path) => relative(FORK, path))
}

const area = (path: string) => {
  const [top, name] = path.split('/')
  if (top === 'modules') return `modules/${name}`
  return ['core', 'ui', 'services', 'locales'].includes(top) ? top : 'root'
}

test('modules never import each other; ui and core stay below them', () => {
  const broken: string[] = []
  for (const file of sources()) {
    const from = area(relative(FORK, file))
    for (const target of forkImports(file).map(area)) {
      const allowed =
        from === 'root' ||
        target === from ||
        target === 'core' ||
        (target === 'root' && from !== 'core') ||
        (target === 'ui' && from.startsWith('modules/')) ||
        (target === 'services' && (from.startsWith('modules/') || from === 'ui')) ||
        (target === 'locales' && from === 'root')
      if (!allowed) broken.push(`${relative(FORK, file)} -> ${target}`)
    }
  }
  expect(broken).toEqual([])
})

test('upstream files import only index.ts, types.ts and config.ts of the fork', () => {
  const upstream = files(SRC).filter((f) => !f.startsWith(FORK + '/'))
  const used = new Set(upstream.flatMap(forkImports))
  expect([...used].sort()).toEqual(['config.ts', 'index.ts', 'types.ts'].filter((f) => used.has(f)))
  expect(used.size).toBeGreaterThan(0)
})

/** Where an element is made by hand: nothing React could draw. */
const HAND_MADE = [
  'ui/react/mount.tsx', // the holders React draws into, given to MapLibre and upstream
  'modules/print/images.ts', // canvases, for the printed picture
  'modules/satellite-dates/picture.ts', // a canvas, for the map: a day's squares
  'modules/userlayers/radio/common.ts', // a canvas, for the map: what several radios reach
  'modules/userlayers/ui/images.ts', // a canvas, to shrink a picture
  'modules/userlayers/map/symbols.ts', // a canvas, for the map's icons
  'modules/userlayers/io/files.ts' // a download link and a file input, never on the page
]

test('what is on screen is React: no redom, no element or HTML made by hand', () => {
  const uses = (pattern: RegExp) =>
    sources()
      .filter((file) => pattern.test(readFileSync(file, 'utf8')))
      .map((file) => relative(FORK, file))
  expect(uses(/from 'redom'/)).toEqual([])
  expect(uses(/\.(innerHTML|outerHTML)\s*=[^=]|insertAdjacentHTML/)).toEqual([])
  expect(uses(/dangerouslySetInnerHTML/)).toEqual(['ui/react/svg-markup.tsx'])
  expect(uses(/document\.createElement/).sort()).toEqual([...HAND_MADE].sort())
})
