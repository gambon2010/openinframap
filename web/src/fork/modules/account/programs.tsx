// Fork: the AI access window (the account's menu; docs/plans/archive/ai-access.md): the programs an
// AI model reaches the map by, what each may do, and its key, shown once. Backend:
// /auth/programs (web-backend/src/fork/auth/programs.py).
import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { AI_ACCESS_URL, AI_ACCESS_URL_IN_CONTAINERS } from '../../config.ts'
import { t } from '../../core/i18n.ts'
import { askToConfirm } from '../../ui/ask.tsx'
import { showModal } from '../../ui/modal.tsx'
import { call } from './api.ts'

type Right = 'may_read' | 'may_change' | 'may_delete'

interface Program extends Record<Right, boolean> {
  id: number
  name: string
  last_used_at: string | null
}

interface MadeKey {
  name: string
  key: string
}

const PROGRAMS = '/auth/programs'

const RIGHTS: [right: Right, label: () => string][] = [
  ['may_read', () => t('programs.read', 'Read')],
  ['may_change', () => t('programs.change', 'Change layers')],
  ['may_delete', () => t('programs.delete', 'Delete items')]
]

export function openPrograms() {
  showModal(t('programs.title', 'AI access'), () => <Programs />)
}

async function allPrograms(): Promise<Program[]> {
  return ((await call(PROGRAMS, 'GET')) as { programs: Program[] }).programs
}

export function Programs() {
  const [programs, setPrograms] = useState<Program[]>([])
  const [made, setMade] = useState<MadeKey | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(
    () => allPrograms().then(setPrograms, (refused: Error) => setError(refused.message)),
    []
  )
  /** Asks the backend, then shows the programs as they are; its answer, none if refused. */
  const ask = useCallback(
    async (url: string, method: string, body?: unknown): Promise<unknown> => {
      setError('')
      try {
        const answer = await call(url, method, body)
        await load()
        return answer
      } catch (refused) {
        setError((refused as Error).message)
        return null
      }
    },
    [load]
  )
  useEffect(() => void load(), [load])

  const newKey = async (name: string, url: string, body?: unknown): Promise<boolean> => {
    const answer = (await ask(url, 'POST', body)) as { key: string } | null
    if (answer) setMade({ name, key: answer.key })
    return Boolean(answer)
  }
  return (
    <>
      <Explained />
      {programs.length > 0 && (
        <table className="oim-accounts">
          <tbody>
            <tr>
              <th>{t('programs.program', 'Program')}</th>
              {RIGHTS.map(([right, label]) => (
                <th key={right}>{label()}</th>
              ))}
              <th>{t('programs.last-used', 'Last used')}</th>
              <th />
            </tr>
            {programs.map((program) => (
              <ProgramRow key={program.id} program={program} ask={ask} newKey={newKey} />
            ))}
          </tbody>
        </table>
      )}
      <p className="oim-accounts-error">{error}</p>
      {made && <KeyShown made={made} />}
      <AddProgram add={(name) => newKey(name, PROGRAMS, { name })} />
    </>
  )
}

function Explained() {
  return (
    <>
      <p>
        {t(
          'programs.about',
          'An AI program on this computer (Open WebUI, Claude Code) can look things up on the map. It sees only the layers of yours that you share with it; what it changes is in the history, under its name.'
        )}
      </p>
      <p>
        {t(
          'programs.where',
          "What a model reads goes where it runs: a local one's stays here, Claude's goes to Anthropic."
        )}
      </p>
    </>
  )
}

interface ProgramRowProps {
  program: Program
  ask: (url: string, method: string, body?: unknown) => Promise<unknown>
  newKey: (name: string, url: string) => Promise<boolean>
}

function ProgramRow({ program, ask, newKey }: ProgramRowProps) {
  const url = `${PROGRAMS}/${program.id}`
  const { name } = program
  const renew = async () => {
    const title = t('programs.new-key', 'New key')
    const message = t('programs.new-key-ask', "{{name}}'s key now stops working.", { name })
    if (await askToConfirm(title, message, title)) await newKey(name, `${url}/key`)
  }
  const remove = async () => {
    const title = t('programs.remove', 'Remove')
    const message = t(
      'programs.remove-ask',
      '{{name}} loses access to the map. What it made in your layers stays.',
      { name }
    )
    if (await askToConfirm(title, message, title)) await ask(url, 'DELETE')
  }
  return (
    <tr>
      <td>{name}</td>
      {RIGHTS.map(([right, label]) => (
        <td key={right}>
          <input
            type="checkbox"
            checked={program[right]}
            aria-label={`${label()}: ${name}`}
            onChange={(event) => void ask(url, 'PATCH', { [right]: event.target.checked })}
          />
        </td>
      ))}
      <td>{lastUsed(program.last_used_at)}</td>
      <td>
        <button type="button" className="oim-button" onClick={() => void renew()}>
          {t('programs.new-key', 'New key')}
        </button>
        <button type="button" className="oim-button" onClick={() => void remove()}>
          {t('programs.remove', 'Remove')}
        </button>
      </td>
    </tr>
  )
}

function lastUsed(at: string | null): string {
  if (!at) return t('programs.never', 'never')
  return new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

/** What to give each program: its address and its key. */
export function claudeCommand(key: string): string {
  return `claude mcp add --transport http map ${AI_ACCESS_URL} --header "Authorization: Bearer ${key}"`
}

function KeyShown({ made }: { made: MadeKey }) {
  return (
    <div className="oim-program-key">
      <h4>{t('programs.key', "{{name}}'s key", { name: made.name })}</h4>
      <p>{t('programs.key-once', "Copy it now: it isn't shown again.")}</p>
      <CopyLine label={t('programs.key-label', 'Key')} text={made.key} />
      <CopyLine
        label={t('programs.open-webui', 'Open WebUI: tools server (MCP, streamable HTTP)')}
        text={AI_ACCESS_URL_IN_CONTAINERS}
      />
      <CopyLine
        label={t('programs.claude-code', 'Claude Code: in a terminal')}
        text={claudeCommand(made.key)}
      />
    </div>
  )
}

function CopyLine({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <label className="oim-copy-line">
      {label}
      <span>
        <input type="text" readOnly value={text} onFocus={(event) => event.target.select()} />
        <button
          type="button"
          className="oim-button"
          onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true))}
        >
          {copied ? t('programs.copied', 'Copied') : t('programs.copy', 'Copy')}
        </button>
      </span>
    </label>
  )
}

function AddProgram({ add }: { add: (name: string) => Promise<boolean> }) {
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    if (await add(String(new FormData(form).get('name')))) form.reset()
  }
  return (
    <form className="oim-accounts-add" onSubmit={(event) => void submit(event)}>
      <h4>{t('programs.add', 'Add a program')}</h4>
      <input
        type="text"
        name="name"
        required
        placeholder={t('programs.name', 'Its name, as the history will show it')}
      />
      <button type="submit" className="oim-button">
        {t('programs.get-key', 'Get a key')}
      </button>
    </form>
  )
}
