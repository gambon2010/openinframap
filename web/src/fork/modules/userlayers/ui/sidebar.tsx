// Fork: My layers' sidebar in the left column: a header (the situation selector, ⚙:
// My layers' settings, in their own window, ×), the list of layers and items
// (outliner/), the only part that scrolls, and its buttons under it. It's as tall as
// its content, up to the bottom of the left column.
import { t } from '../../../core/i18n.ts'
import { showModal } from '../../../ui/modal.tsx'
import { PanelButton, PanelHeader } from '../../../ui/panel.tsx'
import { useChanges } from '../../../ui/react/use-changes.ts'
import type { Store } from '../state/store.ts'
import { FooterButtons } from './outliner/footer.tsx'
import { OutlinerList } from './outliner/index.tsx'
import { Preferences } from './preferences.tsx'
import { SituationChoice } from './situations.tsx'
import type { Workspace } from './workspace.tsx'

export function Sidebar({ ws }: { ws: Workspace }) {
  useChanges(ws)
  if (!ws.isOpen) return null
  const { store, outliner } = ws
  return (
    <div className="maplibregl-ctrl oim-ul-sidebar">
      <PanelHeader
        title={t('userlayers.title', 'My layers')}
        closeTitle={t('userlayers.close', 'Close My layers')}
        onClose={() => ws.toggle(false)}
      >
        <SituationChoice situations={ws.situations} />
        <PanelButton
          className="oim-ul-settings-button"
          title={t('userlayers.settings', 'My layers settings: colour, labels, bearings')}
          onClick={() => openPreferences(ws)}
        >
          ⚙
        </PanelButton>
      </PanelHeader>
      <div className="oim-ul-outline">
        {store.loaded ? (
          <>
            <Troubles store={store} />
            <OutlinerList list={outliner} />
          </>
        ) : (
          <p className="oim-ul-hint">{t('userlayers.loading', 'Loading...')}</p>
        )}
      </div>
      <div className="oim-ul-footer">{store.loaded && <FooterButtons list={outliner} />}</div>
    </div>
  )
}

/** The layers can't be loaded or saved, or the unsaved changes kept in this browser. */
function Troubles({ store }: { store: Store }) {
  return (
    <>
      {store.error && (
        <p className="oim-ul-error">
          {t(
            'userlayers.error',
            "The backend can't be reached, so layers can't be loaded or saved: {{error}}",
            { error: store.error }
          )}
        </p>
      )}
      {store.keepTrouble && store.pending.length > 0 && (
        <p className="oim-ul-error">
          {t(
            'userlayers.not-kept',
            "Your unsaved changes can't be kept in this browser ({{error}}): if the page is reloaded or closed before you Save, they're lost. Save now.",
            { error: store.keepTrouble }
          )}
        </p>
      )}
    </>
  )
}

function openPreferences({ store, renderer }: Workspace) {
  showModal(t('userlayers.settings-title', 'My layers settings'), () => (
    <Preferences redraw={() => void renderer.render(store.layers, store.hidden)} />
  ))
}
