// Fork: the servers the map uses that can be switched for the current tab: where each
// is kept, what's a good address, what to do with a new one, and how to change it for
// good. Defaults come from web/.env (VITE_BASEMAP_URL, VITE_PHOTON_URL, VITE_WIKI_URL).
import type { ReactNode } from 'react'
import type { Map, MapSourceDataEvent, VectorTileSource } from 'maplibre-gl'
import {
  BASEMAP_SESSION_KEY,
  CONFIGURED_BASEMAP_URL,
  CONFIGURED_PHOTON_URL,
  CONFIGURED_WIKI_URL,
  DEFAULT_BASEMAP_URL,
  DEFAULT_WIKI_URL,
  PHOTON_SESSION_KEY,
  WIKI_SESSION_KEY
} from '../../config.ts'
import { Changes } from '../../core/changes.ts'
import { t } from '../../core/i18n.ts'
import { checkWiki } from '../../services/wiki.ts'

const BASEMAP_SOURCE = 'basemap'
const BASEMAP_EXAMPLE = 'http://localhost:8001/background/{z}/{x}/{y}.mvt'
const PHOTON_EXAMPLE = 'http://localhost:2322'
const PHOTON_PROJECT = 'https://github.com/komoot/photon'
/** How long Photon has to answer when it's switched to. */
const PHOTON_WAIT_MS = 5000

/** How a source is doing, shown under it. */
export interface SourceStatus {
  text: string
  kind: 'ok' | 'error'
}

/** One source that can be switched. */
export interface MapSource {
  label: string
  placeholder: string
  /** Its override for this tab, in the session storage. */
  sessionKey: string
  /** Its address by default. */
  configured: string
  /** Where the default comes from. */
  origin: string
  /** What's wrong with an address, or null. */
  problem: (url: string) => string | null
  /** Starts using an address (without a problem); what came of it. */
  use: (url: string) => Promise<SourceStatus>
  help: ReactNode
}

function badStart(url: string): string | null {
  return /^(https?:\/\/|\/)/.test(url)
    ? null
    : t('sources.invalid-start', 'The URL must start with http://, https:// or /.')
}

/** Whether tiles of the background map couldn't be loaded since it was last switched. */
class BasemapTrouble extends Changes {
  failed = false

  set(failed: boolean) {
    if (failed === this.failed) return
    this.failed = failed
    this.notify()
  }

  get status(): SourceStatus | null {
    if (!this.failed) return null
    const text = t(
      'sources.load-error',
      "Couldn't load background tiles from this URL. Check it's right and the server is running."
    )
    return { text, kind: 'error' }
  }
}

export const basemapTrouble = new BasemapTrouble()

export function watchBasemap(map: Map) {
  map.on('error', (event) => {
    if ((event as unknown as MapSourceDataEvent).sourceId === BASEMAP_SOURCE) basemapTrouble.set(true)
  })
}

export function basemapSource(map: Map): MapSource {
  return {
    label: t('sources.basemap', 'Background map tiles'),
    placeholder: BASEMAP_EXAMPLE,
    sessionKey: BASEMAP_SESSION_KEY,
    configured: CONFIGURED_BASEMAP_URL,
    origin:
      CONFIGURED_BASEMAP_URL === DEFAULT_BASEMAP_URL
        ? t('sources.origin-local', 'Default: the background maps downloaded on this computer.')
        : t('sources.origin-env', 'Default, from VITE_BASEMAP_URL in web/.env.'),
    problem: (url) => badStart(url) ?? missingParts(url),
    use: async (url) => {
      basemapTrouble.set(false)
      ;(map.getSource(BASEMAP_SOURCE) as VectorTileSource | undefined)?.setTiles([url])
      const text =
        url === CONFIGURED_BASEMAP_URL
          ? t('sources.reset-done', 'Back to the default background map.')
          : t('sources.applied', 'Background map switched for this tab.')
      return { text, kind: 'ok' }
    },
    help: <BasemapHelp />
  }
}

function missingParts(url: string): string | null {
  return ['{z}', '{x}', '{y}'].every((part) => url.includes(part))
    ? null
    : t('sources.invalid-template', 'The URL must contain {z}, {x} and {y}.')
}

export function photonSource(): MapSource {
  return {
    label: t('sources.photon', 'Address search (Photon, optional)'),
    placeholder: t('sources.photon-placeholder', 'e.g. http://localhost:2322 (empty = not used)'),
    sessionKey: PHOTON_SESSION_KEY,
    configured: CONFIGURED_PHOTON_URL,
    origin: CONFIGURED_PHOTON_URL
      ? t('sources.photon-origin-env', 'Default, from VITE_PHOTON_URL in web/.env.')
      : t('sources.photon-origin-none', 'Not used. Places in your region are found without it.'),
    problem: (url) => (url ? badStart(url) : null),
    use: checkPhoton,
    help: <PhotonHelp />
  }
}

async function checkPhoton(url: string): Promise<SourceStatus> {
  if (!url) {
    const text = t('sources.photon-off', 'Not using Photon. Places in your region are still found.')
    return { text, kind: 'ok' }
  }
  try {
    const response = await fetch(`${url.replace(/\/+$/, '')}/api?q=berlin&limit=1`, {
      signal: AbortSignal.timeout(PHOTON_WAIT_MS)
    })
    if (!response.ok) throw new Error(String(response.status))
    await response.json()
    return { text: t('sources.photon-ok', 'Photon is answering; search uses it in this tab.'), kind: 'ok' }
  } catch {
    // Out of reach, or not a Photon: said under it.
    const text = t(
      'sources.photon-error',
      "Couldn't reach Photon at this URL. Check it's right and the server is running."
    )
    return { text, kind: 'error' }
  }
}

export function wikiSource(): MapSource {
  return {
    label: t('sources.wiki', 'Wiki pages (Kiwix server)'),
    placeholder: DEFAULT_WIKI_URL,
    sessionKey: WIKI_SESSION_KEY,
    configured: CONFIGURED_WIKI_URL,
    origin:
      CONFIGURED_WIKI_URL === DEFAULT_WIKI_URL
        ? t('sources.wiki-origin', 'Default: the Kiwix server on this computer.')
        : t('sources.wiki-origin-env', 'Default, from VITE_WIKI_URL in web/.env.'),
    problem: (url) => (url ? badStart(url) : null),
    use: tryWiki,
    help: <WikiHelp />
  }
}

async function tryWiki(url: string): Promise<SourceStatus> {
  const answers = await checkWiki(url)
  if (answers) return { text: t('sources.wiki-ok', 'It answers: wiki links open there.'), kind: 'ok' }
  if (!url) return { text: t('sources.wiki-off', 'Wiki links open online.'), kind: 'ok' }
  const text = t('sources.wiki-error', "It doesn't answer from here: wiki links open online meanwhile.")
  return { text, kind: 'error' }
}

/** "…set VITE_X in web/.env: VITE_X=example" */
function SetInEnv({ intro, name, example }: { intro: string; name: string; example: string }) {
  return (
    <>
      <p>
        {intro} <code>{name}</code> {t('sources.help-2', 'in')} <code>web/.env</code>:
      </p>
      <pre>{`${name}=${example}`}</pre>
    </>
  )
}

function ThenRestart({ children }: { children?: ReactNode }) {
  return (
    <p>
      {t('sources.help-3', 'Then restart the frontend (Ctrl+C in its window, then')}{' '}
      <code>bash scripts/start.sh</code>).{children}
    </p>
  )
}

function BasemapHelp() {
  return (
    <>
      <SetInEnv
        intro={t('sources.help-1', 'To change the default for this copy of the project, set')}
        name="VITE_BASEMAP_URL"
        example={BASEMAP_EXAMPLE}
      />
      <ThenRestart>
        {' '}
        {t('sources.help-local', 'Remove the line to go back to the background maps downloaded here.')}
      </ThenRestart>
      <p>
        {t(
          'sources.help-5',
          'The URL must contain {z}, {x} and {y}, and the tiles must use the Protomaps basemap layers. To get an offline background map for your region, run "bash scripts/build-region.sh": it downloads one and sets this for you.'
        )}
      </p>
    </>
  )
}

function PhotonHelp() {
  return (
    <>
      <p>
        {t(
          'sources.photon-help-1',
          "Photon is a search server for addresses and places from OpenStreetMap. Cities, towns and villages in the region you built are found without it; Photon adds street addresses and places elsewhere. The setup scripts don't install it: see"
        )}{' '}
        <a href={PHOTON_PROJECT} target="_blank" rel="noopener noreferrer">
          github.com/komoot/photon
        </a>
        .
      </p>
      <SetInEnv
        intro={t('sources.photon-help-2', 'To use one by default, set')}
        name="VITE_PHOTON_URL"
        example={PHOTON_EXAMPLE}
      />
      <ThenRestart />
    </>
  )
}

function WikiHelp() {
  return (
    <>
      <p>
        {t(
          'sources.wiki-help',
          'Links to a page kept in the wiki files on this computer open on this server; the others go online. After adding or changing files, run'
        )}{' '}
        <code>uv run --project scripts --group wiki scripts/wiki_pages.py FOLDER</code>.
      </p>
      <SetInEnv
        intro={t('sources.help-1', 'To change the default for this copy of the project, set')}
        name="VITE_WIKI_URL"
        example={DEFAULT_WIKI_URL}
      />
      <ThenRestart />
    </>
  )
}
