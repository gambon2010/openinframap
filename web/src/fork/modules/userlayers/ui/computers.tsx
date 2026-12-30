// Fork: the other computers layers are shared with, each with its own copy of the app and
// no server between them (docs/plans/archive/peer-to-peer-layers.md): this one's name and the text
// another links it with, the computers linked (linked-computer.tsx), and opening a file one
// of them made. Which layers go to which: each layer's own sharing window (sharing.tsx).
import { useCallback, useEffect, useState } from 'react'
import { t, tn } from '../../../core/i18n.ts'
import { FormRow, TextField } from '../../../ui/form.tsx'
import { showModal } from '../../../ui/modal.tsx'
import { pickFile } from '../io/files.ts'
import {
  type Computers,
  LAYERS_FILE,
  type Opened,
  linkComputer,
  loadComputers,
  nameThisComputer,
  openFile
} from '../state/computers.ts'
import { LinkedComputer, type Run } from './linked-computer.tsx'
import type { Workspace } from './workspace.tsx'
import './computers.css'

/** By the network, layers are offered and computers heard from at any time. */
const LOOK_AGAIN_MS = 5000

export function openComputers(ws: Workspace) {
  showModal(
    t('userlayers.computers', 'Other computers'),
    () => <ComputersWindow onOpened={() => void ws.toCheck.load()} />,
    'oim-ul-computers'
  )
}

export function ComputersWindow({ onOpened }: { onOpened: () => void }) {
  const [now, setNow] = useState<Computers | null>(null)
  const [error, setError] = useState('')
  const [said, setSaid] = useState('')
  const run = useCallback<Run>((request) => {
    setError('')
    request().then(setNow, (reason: Error) => setError(reason.message))
  }, [])
  useEffect(() => {
    loadComputers().then(setNow, (reason: Error) => setError(reason.message))
    const again = setInterval(() => void loadComputers().then(setNow, () => undefined), LOOK_AGAIN_MS)
    return () => clearInterval(again)
  }, [])

  const open = async () => {
    const file = await pickFile(LAYERS_FILE)
    if (!file) return
    setSaid('')
    run(async () => {
      setSaid(openedWords(await openFile(file)))
      onOpened()
      return loadComputers()
    })
  }
  if (!now) return error ? <p className="oim-ul-sharing-error">{error}</p> : null
  return (
    <>
      <p className="oim-ul-hint">
        {t(
          'userlayers.computers-intro',
          'Share layers with another computer that has its own copy of the map. Each goes on working alone, and they catch up by a file, or by themselves when they can reach each other.'
        )}
      </p>
      {now.may_link && <ThisComputer me={now.me} run={run} />}
      <h3>{t('userlayers.computers-linked', 'Linked computers')}</h3>
      {now.computers.map((computer) => (
        <LinkedComputer key={computer.id} computer={computer} mayLink={now.may_link} run={run} />
      ))}
      {!now.computers.length && (
        <p className="oim-ul-hint">
          {now.may_link
            ? t('userlayers.computers-none', 'None yet.')
            : t('userlayers.computers-ask-admin', 'None yet: an admin of this computer can link one.')}
        </p>
      )}
      {now.may_link && <NewLink run={run} />}
      {now.computers.length > 0 && (
        <button type="button" className="oim-button primary" onClick={() => void open()}>
          {t('userlayers.computers-open', 'Open a file from another computer…')}
        </button>
      )}
      {said && <p role="status">{said}</p>}
      {error && <p className="oim-ul-sharing-error">{error}</p>}
    </>
  )
}

function openedWords({ from, changes, to_check, new_layers }: Opened): string {
  const words = [
    changes
      ? tn('userlayers.opened', '1 change from {{from}}.', '{{count}} changes from {{from}}.', changes, {
          from
        })
      : t('userlayers.opened-nothing', 'Nothing new from {{from}}.', { from })
  ]
  if (new_layers.length)
    words.push(t('userlayers.opened-layers', 'New here: {{names}}.', { names: new_layers.join(', ') }))
  if (to_check)
    words.push(
      tn(
        'userlayers.opened-check',
        '1 is to check (at the bottom of the map).',
        '{{count}} are to check (at the bottom of the map).',
        to_check
      )
    )
  return words.join(' ')
}

function ThisComputer({ me, run }: { me: Computers['me']; run: Run }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await navigator.clipboard.writeText(me.text)
    setCopied(true)
  }
  return (
    <>
      <h3>{t('userlayers.this-computer', 'This computer')}</h3>
      <div className="oim-form">
        <FormRow label={t('userlayers.computer-name', 'Name')}>
          <TextField
            field="computer-name"
            value={me.name}
            onChange={(name) => run(() => nameThisComputer(name, me.address))}
          />
        </FormRow>
        <FormRow
          label={t('userlayers.computer-address', 'Address')}
          help={t(
            'userlayers.computer-address-help',
            'Where the others reach it on the network, as in their browser. Empty: by file only, or this one goes to them.'
          )}
        >
          <TextField
            field="computer-address"
            value={me.address}
            placeholder="https://192.168.1.20:8800"
            onChange={(address) => run(() => nameThisComputer(me.name, address))}
          />
        </FormRow>
      </div>
      <button type="button" className="oim-button" onClick={() => void copy()}>
        {copied
          ? t('userlayers.computer-copied', 'Copied: paste it on the other computer')
          : t('userlayers.computer-copy', 'Copy its link text')}
      </button>
    </>
  )
}

/** The other's link text, pasted; each does it with the other's. */
function NewLink({ run }: { run: Run }) {
  const [text, setText] = useState('')
  const link = () =>
    run(async () => {
      const now = await linkComputer(text)
      setText('')
      return now
    })
  return (
    <div className="oim-ul-new-link">
      <textarea
        rows={2}
        value={text}
        aria-label={t('userlayers.computer-text', "The other computer's link text")}
        placeholder={t('userlayers.computer-paste', "Paste the other computer's link text here")}
        onChange={(event) => setText(event.target.value)}
      />
      <button type="button" className="oim-button" disabled={!text.trim()} onClick={link}>
        {t('userlayers.computer-link', 'Link it')}
      </button>
    </div>
  )
}
