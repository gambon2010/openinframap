// Fork: one linked computer in the other computers' window (computers.tsx): the code to
// compare first, then what it offers, the layers shared, its file, and ending the link.
import { t } from '../../../core/i18n.ts'
import { askToConfirm } from '../../../ui/ask.tsx'
import { FormRow, TextField } from '../../../ui/form.tsx'
import { downloadBlob } from '../io/files.ts'
import {
  type Computers,
  LAYERS_FILE,
  type LinkedComputer as Linked,
  answerOffer,
  changeComputer,
  fileFor,
  loadComputers,
  unlinkComputer
} from '../state/computers.ts'

/** Ahead by more than this, its changes win when they shouldn't: said. */
const CLOCK_AHEAD_SECONDS = 120

/** What the window's parts do: run a request, show how the computers are after it. */
export type Run = (request: () => Promise<Computers>) => void

interface LinkedComputerProps {
  computer: Linked
  mayLink: boolean
  run: Run
}

export function LinkedComputer({ computer, mayLink, run }: LinkedComputerProps) {
  const { id, name } = computer
  const unlink = async () => {
    const yes = await askToConfirm(
      t('userlayers.computer-unlink', 'End the link'),
      t(
        'userlayers.computer-unlink-ask',
        'End the link with {{name}}? Nothing more goes either way. The layers stay on both computers as they are.',
        { name }
      ),
      t('userlayers.computer-unlink', 'End the link')
    )
    if (yes) run(() => unlinkComputer(id))
  }
  return (
    <section className="oim-ul-computer">
      <div className="oim-ul-computer-head">
        <strong>{name}</strong>
        {computer.confirmed && <span className="oim-ul-hint">{heardWords(computer)}</span>}
        {mayLink && (
          <button type="button" className="oim-button" onClick={() => void unlink()}>
            {t('userlayers.computer-unlink', 'End the link')}
          </button>
        )}
      </div>
      {computer.confirmed ? (
        <Exchanges computer={computer} mayLink={mayLink} run={run} />
      ) : (
        <CodeToCompare computer={computer} mayLink={mayLink} run={run} />
      )}
    </section>
  )
}

function heardWords({ last_heard, address, trouble }: Linked): string {
  if (address && trouble) return trouble
  if (!last_heard) return t('userlayers.computer-never', 'Nothing from it yet')
  const when = new Date(last_heard).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
  return t('userlayers.computer-heard', 'Last heard {{when}}', { when })
}

function CodeToCompare({ computer, mayLink, run }: LinkedComputerProps) {
  return (
    <>
      <p>
        {t(
          'userlayers.computer-compare',
          'Link this computer on {{name}} too, then compare: both must show the same code (read it out, by phone for instance).',
          { name: computer.name }
        )}
      </p>
      <p className="oim-ul-code">{computer.code}</p>
      {mayLink && (
        <button
          type="button"
          className="oim-button primary"
          onClick={() => run(() => changeComputer(computer.id, { confirmed: true }))}
        >
          {t('userlayers.computer-same', 'The codes are the same')}
        </button>
      )}
    </>
  )
}

function Exchanges({ computer, mayLink, run }: LinkedComputerProps) {
  const { id, name, address, layers, offers } = computer
  const save = () =>
    run(async () => {
      downloadBlob(await fileFor(id), `${name}${LAYERS_FILE}`)
      return loadComputers()
    })
  return (
    <>
      {computer.clock_ahead_seconds > CLOCK_AHEAD_SECONDS && (
        <p className="oim-ul-sharing-error">
          {t(
            'userlayers.computer-clock',
            'Its clock is {{count}} minutes ahead: when both change the same thing, its changes win even if they came first.',
            { count: Math.round(computer.clock_ahead_seconds / 60) }
          )}
        </p>
      )}
      {offers.map((offer) => (
        <p key={offer.id} className="oim-ul-offer">
          {offer.level === 'view'
            ? t('userlayers.offer-view', 'Would like to share "{{name}}", to view.', { name: offer.name })
            : t('userlayers.offer-modify', 'Would like to share "{{name}}", to change.', {
                name: offer.name
              })}
          <button
            type="button"
            className="oim-button primary"
            onClick={() => run(() => answerOffer(id, offer.id, true))}
          >
            {t('userlayers.offer-accept', 'Accept')}
          </button>
          <button
            type="button"
            className="oim-button"
            onClick={() => run(() => answerOffer(id, offer.id, false))}
          >
            {t('userlayers.offer-refuse', 'No')}
          </button>
        </p>
      ))}
      <p>
        {layers.length
          ? t('userlayers.computer-layers', 'Shared: {{names}}', { names: layers.map(layerWords).join(', ') })
          : t(
              'userlayers.computer-no-layers',
              'No layer shared with it yet: right-click one in the list, then Share…'
            )}
      </p>
      {mayLink && (
        <FormRow label={t('userlayers.computer-address', 'Address')}>
          <TextField
            field={`address-${id}`}
            value={address}
            placeholder={t('userlayers.computer-by-file', 'None: by file, or it comes here by itself')}
            onChange={(given) => run(() => changeComputer(id, { address: given }))}
          />
        </FormRow>
      )}
      {layers.length > 0 && (
        <button type="button" className="oim-button" onClick={save}>
          {t('userlayers.computer-file', 'Save a file for it')}
        </button>
      )}
    </>
  )
}

const layerWords = ({ name, waiting }: Linked['layers'][number]) =>
  waiting ? t('userlayers.computer-waiting', '{{name}} (not there yet)', { name }) : name
