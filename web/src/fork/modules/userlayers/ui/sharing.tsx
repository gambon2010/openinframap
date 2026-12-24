// Fork: sharing a layer (docs/plans/archive/sync.md, "Owners and sharing"), from its menu
// (outliner/menus.tsx), for its owner: every other account, with no access, view or modify.
// Saved at once (backend: userdata/sharing.py); no Save needed.
import { useEffect, useState } from 'react'
import { t } from '../../../core/i18n.ts'
import { showModal } from '../../../ui/modal.tsx'
import type { UserLayer } from '../model/model.ts'
import type { LayerSharing } from '../state/api.types.ts'
import { layerSharing, shareLayer } from '../state/api.ts'

type Level = 'view' | 'modify' | null

export function openSharing(layer: UserLayer) {
  showModal(
    t('userlayers.share-title', 'Share "{{name}}"', { name: layer.name }),
    () => <Sharing layerId={layer.id} />,
    'oim-ul-sharing'
  )
}

function Sharing({ layerId }: { layerId: string }) {
  const [sharing, setSharing] = useState<LayerSharing | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    layerSharing(layerId).then(setSharing, (reason: Error) => setError(reason.message))
  }, [layerId])
  const share = async (person: number, level: Level) => {
    setError('')
    try {
      setSharing(await shareLayer(layerId, person, level))
    } catch (reason) {
      // Said under the list, which stays as it was.
      setError((reason as Error).message)
    }
  }
  if (!sharing && !error) return <p>{t('userlayers.share-loading', 'Loading…')}</p>
  return (
    <>
      {sharing && <People people={sharing.people} onShare={(person, level) => void share(person, level)} />}
      {error && <p className="oim-ul-sharing-error">{error}</p>}
    </>
  )
}

interface PeopleProps {
  people: LayerSharing['people']
  onShare: (person: number, level: Level) => void
}

function People({ people, onShare }: PeopleProps) {
  return (
    <>
      <p className="oim-ul-sharing-note">
        {t('userlayers.share-intro', 'Who else can see or change this layer.')}
      </p>
      {people.length ? (
        <table className="oim-ul-sharing-list">
          <tbody>
            {people.map(({ id, name, level }) => (
              <tr key={id}>
                <td>{name}</td>
                <td>
                  <select
                    aria-label={name}
                    value={level ?? ''}
                    onChange={(event) => onShare(id, (event.target.value || null) as Level)}
                  >
                    <option value="">{t('userlayers.share-none', 'No access')}</option>
                    <option value="view">{t('userlayers.share-view', 'Can view')}</option>
                    <option value="modify">{t('userlayers.share-modify', 'Can change')}</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p>{t('userlayers.share-nobody', 'There are no other accounts yet.')}</p>
      )}
    </>
  )
}
