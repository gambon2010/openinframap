// Fork: the logged-in account (docs/plans/archive/sync.md, "Login for the whole app"; the
// backend's web-backend/src/fork/auth/). A button among the map's (top right) says
// who is logged in, with "AI access" (programs.tsx) and "Log out"; admins manage the accounts in Settings
// (accounts.tsx). When the session
// has ended (an answer 401 from this site), back to the login page.
import { MapButton, addMapButton } from '../../ui/map-button.tsx'
import { PersonIcon } from '../../ui/icons.tsx'
import { openContextMenuFor } from '../../ui/context-menu.tsx'
import { t } from '../../core/i18n.ts'
import { ForkModule } from '../../types.ts'
import { addSettingsSection } from '../../ui/settings.tsx'
import { Accounts } from './accounts.tsx'
import { openPrograms } from './programs.tsx'
import './account.css'

/** Its section's place in Settings. */
const SETTINGS_ORDER = 90

export interface Me {
  name: string
  is_admin: boolean
}

function loginUrl(): string {
  return `/login?next=${encodeURIComponent(location.pathname + location.search + location.hash)}`
}

/** An answer from this site saying the session has ended (not from logging in itself). */
export function sessionEnded(url: string, status: number, origin = location.origin): boolean {
  if (status !== 401) return false
  const target = new URL(url, origin)
  return target.origin === origin && !target.pathname.startsWith('/auth/')
}

function watchForLogout() {
  const fetch = window.fetch.bind(window)
  window.fetch = async (input, init) => {
    const response = await fetch(input, init)
    const url = input instanceof Request ? input.url : String(input)
    if (sessionEnded(url, response.status)) location.assign(loginUrl())
    return response
  }
}

async function logout() {
  await fetch('/auth/logout', { method: 'POST' }).catch(() => undefined)
  location.assign('/login')
}

function AccountButton({ me }: { me: Me }) {
  const title = t('account.button', 'Logged in as {{name}}', { name: me.name })
  const openMenu = (button: HTMLButtonElement) =>
    openContextMenuFor(button, [
      { heading: title },
      { label: t('programs.open', 'AI access…'), run: openPrograms },
      { label: t('account.logout', 'Log out'), run: () => void logout() }
    ])
  return (
    <MapButton className="oim-account-button" title={title} onClick={openMenu}>
      <PersonIcon />
    </MapButton>
  )
}

const account: ForkModule = {
  init: ({ map }) => {
    watchForLogout()
    void fetch('/auth/me').then(async (response) => {
      if (!response.ok) return
      const me = (await response.json()) as Me
      addMapButton(map, <AccountButton me={me} />)
      if (me.is_admin) addSettingsSection({ content: <Accounts me={me} />, order: SETTINGS_ORDER })
    })
  }
}

export default account
