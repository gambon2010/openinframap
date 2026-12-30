// Fork: the linked computers a layer is shared with (computers.tsx links them), in its
// sharing window (sharing.tsx). None linked: nothing said.
import { useEffect, useState } from 'react'
import { t } from '../../../core/i18n.ts'
import { type LayerComputers, layerComputers, shareWithComputer } from '../state/computers.ts'
import { type Level, LevelSelect } from './level-select.tsx'

export function SharedComputers({ layerId }: { layerId: string }) {
  const [shared, setShared] = useState<LayerComputers['computers']>([])
  const [error, setError] = useState('')
  const failed = (reason: Error) => setError(reason.message)
  useEffect(() => {
    layerComputers(layerId).then(({ computers }) => setShared(computers), failed)
  }, [layerId])
  const share = async (computer: string, level: Level) => {
    setError('')
    await shareWithComputer(layerId, computer, level).then(({ computers }) => setShared(computers), failed)
  }
  return (
    <>
      {shared.length > 0 && (
        <>
          <p className="oim-ul-sharing-note">
            {t(
              'userlayers.share-computers',
              'Other computers: each keeps its own copy, brought up to date by file or by the network (Other computers, under the list).'
            )}
          </p>
          <table className="oim-ul-sharing-list">
            <tbody>
              {shared.map((computer) => (
                <tr key={computer.id}>
                  <td>{computer.name}</td>
                  <td>
                    <SharedWith {...computer} onChange={(level) => void share(computer.id, level)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {error && <p className="oim-ul-sharing-error">{error}</p>}
    </>
  )
}

type SharedWithProps = Omit<LayerComputers['computers'][number], 'id'> & { onChange: (level: Level) => void }

function SharedWith({ name, level, received, onChange }: SharedWithProps) {
  if (!received || !level) return <LevelSelect name={name} level={level} onChange={onChange} />
  return (
    <>
      {`${t('userlayers.share-from', 'Comes from there')} `}
      <button
        type="button"
        className="oim-button"
        title={t('userlayers.share-stop-help', 'It becomes a layer of your own; what is there stays')}
        onClick={() => onChange(null)}
      >
        {t('userlayers.share-stop', 'Stop')}
      </button>
    </>
  )
}
