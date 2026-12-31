/*
 * "Map sources" (in the Settings window): shows which servers the map uses (background map,
 * optional Photon geocoder, the wiki's: sources.tsx) and lets you switch them for the current tab.
 *
 * Overrides are kept in sessionStorage, so they last until the tab is closed.
 */
import { type KeyboardEvent, useState } from 'react'
import clsx from 'clsx'
import type { Map } from 'maplibre-gl'
import { getSessionUrl, setSessionUrl } from '../../config.ts'
import { t } from '../../core/i18n.ts'
import { useChanges } from '../../ui/react/use-changes.ts'
import {
  type MapSource,
  type SourceStatus,
  basemapSource,
  basemapTrouble,
  photonSource,
  wikiSource
} from './sources.tsx'
import './map-sources.css'

/** The map sources, as a section of the Settings window (fork/ui/settings.tsx). */
export function MapSources({ map }: { map: Map }) {
  useChanges(basemapTrouble)
  return (
    <section className="oim-map-sources">
      <h3>{t('sources.name', 'Map sources')}</h3>
      <SourceRow source={basemapSource(map)} trouble={basemapTrouble.status} autoFocus />
      <SourceRow source={photonSource()} trouble={null} />
      <SourceRow source={wikiSource()} trouble={null} />
      <p className="oim-map-sources-note">
        {t('sources.session-note', 'Changes here only last until you close this tab.')}
      </p>
    </section>
  )
}

interface SourceRowProps {
  source: MapSource
  /** What goes wrong with the address in use. */
  trouble: SourceStatus | null
  autoFocus?: boolean
}

/** One source: a URL field with its origin, buttons, status and help. */
export function SourceRow({ source, trouble, autoFocus }: SourceRowProps) {
  const inUse = () => getSessionUrl(source.sessionKey) ?? source.configured
  const [typed, setTyped] = useState(inUse)
  const [answer, setAnswer] = useState<SourceStatus | null>(null)
  const status = trouble ?? answer
  const switchTo = async (url: string) => {
    // Only real overrides, so a later change to web/.env takes effect.
    setSessionUrl(source.sessionKey, url === source.configured ? null : url)
    setTyped(url)
    setAnswer({ text: t('sources.checking', 'Checking…'), kind: 'ok' })
    setAnswer(await source.use(url))
  }
  const apply = () => {
    const url = typed.trim()
    const problem = source.problem(url)
    if (problem) setAnswer({ text: problem, kind: 'error' })
    else void switchTo(url)
  }
  const applyOnEnter = (event: KeyboardEvent) => {
    if (event.key === 'Enter') apply()
  }
  return (
    <div className="oim-map-sources-row">
      <label className="oim-map-sources-label">{source.label}</label>
      <input
        type="text"
        className="oim-map-sources-input"
        spellCheck={false}
        placeholder={source.placeholder}
        aria-label={source.label}
        autoFocus={autoFocus}
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
        onKeyDown={applyOnEnter}
      />
      <p className="oim-map-sources-origin">
        {inUse() === source.configured
          ? source.origin
          : t('sources.origin-session', 'Changed for this tab only.')}
      </p>
      <div className="oim-map-sources-buttons">
        <button type="button" className="oim-map-sources-primary" onClick={apply}>
          {t('sources.apply', 'Use this URL')}
        </button>
        <button type="button" onClick={() => void switchTo(source.configured)}>
          {t('sources.reset', 'Reset to default')}
        </button>
      </div>
      <p className={clsx('oim-map-sources-status', status?.kind)} role="status">
        {status?.text}
      </p>
      <SourceHelp source={source} />
    </div>
  )
}

function SourceHelp({ source }: { source: MapSource }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        className="oim-map-sources-link"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="oim-map-sources-info-icon" aria-hidden="true">
          i
        </span>
        {t('sources.how-default', 'How do I change the default?')}
      </button>
      {open && <div className="oim-map-sources-help">{source.help}</div>}
    </>
  )
}
