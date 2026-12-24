// Fork: the accounts, for admins (Settings → Accounts): add one, give or take the
// admin right, set a new password, disable one. Backend:
// /auth/users (web-backend/src/fork/auth/routes.py).
import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { t } from '../../core/i18n.ts'
import { askForPassword } from '../../ui/ask.tsx'
import type { Me } from './index.tsx'

interface Account {
  id: number
  name: string
  is_admin: boolean
  disabled: boolean
}

async function call(url: string, method: string, body?: unknown): Promise<unknown> {
  const response = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined
  })
  if (!response.ok) throw new Error((await response.text()) || response.statusText)
  return response.json()
}

/** Why a right can't be changed here (the box is disabled), or '' if it can. */
export function lockedReason(
  account: Pick<Account, 'name' | 'is_admin'>,
  key: 'is_admin' | 'disabled',
  me: string
): string {
  if (account.name === me) {
    return t('account.locked-self', 'Your own: another admin can change it')
  }
  if (key === 'disabled' && account.is_admin) {
    return t('account.locked-admin', 'An admin: take away the admin right first')
  }
  return ''
}

async function allAccounts(): Promise<Account[]> {
  return ((await call('/auth/users', 'GET')) as { users: Account[] }).users
}

/** The Settings window's section. */
export function Accounts({ me }: { me: Me }) {
  const [accounts, setAccounts] = useState<Account[]>([])
  const [error, setError] = useState('')
  const load = useCallback(() => allAccounts().then(setAccounts, (e: Error) => setError(e.message)), [])
  useEffect(() => void load(), [load])

  /** Asks the backend for a change, then shows the accounts as they are; whether it
   * was made. */
  const ask = async (url: string, method: string, body: unknown): Promise<boolean> => {
    setError('')
    const problem = await call(url, method, body).then(
      () => '',
      (e: Error) => e.message
    )
    setError(problem)
    await load()
    return !problem
  }
  return (
    <section className="oim-settings-section">
      <h3>{t('account.title', 'Accounts')}</h3>
      <table className="oim-accounts">
        <tbody>
          <tr>
            <th>{t('account.name', 'Name')}</th>
            <th>{t('account.admin', 'Admin')}</th>
            <th>{t('account.disabled', 'Disabled')}</th>
            <th />
          </tr>
          {accounts.map((account) => (
            <AccountRow
              key={account.id}
              account={account}
              me={me.name}
              change={(changes) => void ask(`/auth/users/${account.id}`, 'PATCH', changes)}
            />
          ))}
        </tbody>
      </table>
      <p className="oim-accounts-error">{error}</p>
      <AddAccount add={(account) => ask('/auth/users', 'POST', account)} />
    </section>
  )
}

type AccountChanges = Partial<Pick<Account, 'is_admin' | 'disabled'>> & { password?: string }

interface AccountRowProps {
  account: Account
  me: string
  change: (changes: AccountChanges) => void
}

function AccountRow({ account, me, change }: AccountRowProps) {
  const askPassword = async () => {
    const title = t('account.new-password', 'New password')
    const label = t('account.password-for', 'New password for {{name}}', { name: account.name })
    const password = await askForPassword(title, label)
    if (password) change({ password })
  }
  return (
    <tr>
      <td>{account.name === me ? `${account.name} (${t('account.you', 'you')})` : account.name}</td>
      <RightCell right="is_admin" label={t('account.admin', 'Admin')} {...{ account, me, change }} />
      <RightCell right="disabled" label={t('account.disabled', 'Disabled')} {...{ account, me, change }} />
      <td>
        <button type="button" className="oim-button" onClick={() => void askPassword()}>
          {t('account.new-password', 'New password')}
        </button>
      </td>
    </tr>
  )
}

interface RightCellProps extends AccountRowProps {
  right: 'is_admin' | 'disabled'
  label: string
}

function RightCell({ account, me, change, right, label }: RightCellProps) {
  const locked = lockedReason(account, right, me)
  return (
    <td>
      <input
        type="checkbox"
        checked={account[right]}
        disabled={Boolean(locked)}
        title={locked || label}
        aria-label={`${label}: ${account.name}`}
        onChange={(event) => change({ [right]: event.target.checked })}
      />
    </td>
  )
}

interface NewAccount {
  name: string
  password: string
  is_admin: boolean
}

function AddAccount({ add }: { add: (account: NewAccount) => Promise<boolean> }) {
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    const given = new FormData(form)
    const added = await add({
      name: String(given.get('name')),
      password: String(given.get('password')),
      is_admin: given.has('is_admin')
    })
    if (added) form.reset()
  }
  return (
    <form className="oim-accounts-add" onSubmit={(event) => void submit(event)}>
      <h4>{t('account.add', 'Add an account')}</h4>
      <input type="text" name="name" placeholder={t('account.name', 'Name')} />
      <input
        type="password"
        name="password"
        autoComplete="new-password"
        placeholder={t('account.password', 'Password (8 characters at least)')}
      />
      <label>
        <input type="checkbox" name="is_admin" />
        {t('account.admin', 'Admin')}
      </label>
      <button type="submit" className="oim-button">
        {t('account.create', 'Create')}
      </button>
    </form>
  )
}
