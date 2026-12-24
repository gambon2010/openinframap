// Fork: the Settings window, opened with the gear among the map's buttons (top
// right). It holds the app's settings, the sections modules add with
// addSettingsSection (e.g. the search, modules/search; the map sources,
// modules/map-sources; accounts). A module's own settings (My layers') are in its own
// window, opened from it.
import { Fragment, type ReactNode } from 'react'
import type { Map } from 'maplibre-gl'
import { t } from '../core/i18n.ts'
import { GearIcon } from './icons.tsx'
import { MapButton, addMapButton } from './map-button.tsx'
import { showModal } from './modal.tsx'

interface SettingsSection {
  /** Drawn afresh each time the window opens. */
  content: ReactNode
  /** Where it goes: lower first. */
  order: number
}

const sections: SettingsSection[] = []

/** Add a section to the Settings window. */
export function addSettingsSection(section: SettingsSection) {
  sections.push(section)
  sections.sort((a, b) => a.order - b.order)
}

function openSettings() {
  showModal(t('settings.title', 'Settings'), () =>
    sections.map((section, at) => <Fragment key={at}>{section.content}</Fragment>)
  )
}

export function addSettings(map: Map) {
  addMapButton(
    map,
    <MapButton className="oim-settings-button" title={t('settings.title', 'Settings')} onClick={openSettings}>
      <GearIcon />
    </MapButton>
  )
}
