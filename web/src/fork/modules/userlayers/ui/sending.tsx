// Fork: the end of My layers' toolbar: whether your changes have reached the others
// (state/sender.ts), and the draft: a switch, and while it's on, Publish and Discard.
import { t, tn } from '../../../core/i18n.ts'
import { askToConfirm, tell } from '../../../ui/ask.tsx'
import { useChanges } from '../../../ui/react/use-changes.ts'
import type { Sender } from '../state/sender.ts'
import { ActionButton } from './buttons.tsx'
import type { Workspace } from './workspace.tsx'

export function Sending({ ws }: { ws: Workspace }) {
  const { sender, store } = ws
  useChanges(sender)
  const pending = store.unsavedCount
  return (
    <>
      {sender.draft ? (
        <DraftButtons ws={ws} pending={pending} />
      ) : (
        <span className="oim-ul-sending" role="status" title={sender.trouble || undefined}>
          {stateWord(sender, pending)}
        </span>
      )}
      <ActionButton
        active={sender.draft}
        aria-pressed={sender.draft}
        title={t(
          'userlayers.draft-title',
          'Draft: your changes stay yours until you publish them (off: sent as you make them)'
        )}
        onClick={() => void switchDraft(ws, pending)}
      >
        {t('userlayers.draft', 'Draft')}
      </ActionButton>
    </>
  )
}

function stateWord({ state }: Sender, pending: number): string {
  if (state === 'conflict') return t('userlayers.sending.conflict', 'Waiting for your choice')
  if (state === 'sending') return t('userlayers.sending.sending', 'Sending…')
  if (state !== 'offline') return t('userlayers.saved', 'Saved')
  if (!pending) return t('userlayers.sending.offline', 'Offline')
  return tn(
    'userlayers.sending.waiting',
    'Offline: 1 change waiting',
    'Offline: {{count}} changes waiting',
    pending
  )
}

function DraftButtons({ ws, pending }: { ws: Workspace; pending: number }) {
  const { store, busy } = ws
  return (
    <>
      <ActionButton
        disabled={!pending || !!busy || !store.view.live}
        title={t('userlayers.discard', 'Discard your draft')}
        onClick={() => void discard(ws, pending)}
      >
        {t('userlayers.discard-button', 'Discard')}
      </ActionButton>
      <ActionButton
        primary={pending > 0}
        disabled={!ws.canPublish()}
        title={
          store.conflicts.length
            ? t('userlayers.publish-conflicts', 'Choose which versions to keep first')
            : t('userlayers.publish-title', 'Send your draft to the others (Ctrl+S)')
        }
        onClick={() => void ws.publish()}
      >
        {busy || publishLabel(pending)}
      </ActionButton>
    </>
  )
}

function publishLabel(pending: number): string {
  if (!pending) return t('userlayers.publish', 'Publish')
  return t('userlayers.publish-n', 'Publish ({{count}})', { count: pending })
}

/** On, or off: what's in the draft is published first, if the person agrees. */
async function switchDraft(ws: Workspace, pending: number) {
  const { sender } = ws
  if (!sender.draft || !pending) {
    sender.setDraft(!sender.draft)
    return
  }
  const sure = await askToConfirm(
    t('userlayers.draft-end', 'End the draft'),
    tn(
      'userlayers.draft-end-confirm',
      'Your change will be published: the others will see it.',
      'Your {{count}} changes will be published: the others will see them.',
      pending
    ),
    t('userlayers.publish', 'Publish')
  )
  if (sure) sender.setDraft(false)
}

/** Forgets the draft, once the person says so (in the middle of the screen). */
async function discard(ws: Workspace, pending: number) {
  const sure = await askToConfirm(
    t('userlayers.discard', 'Discard your draft'),
    tn(
      'userlayers.discard-confirm',
      'Forget the change in your draft?',
      'Forget the {{count}} changes in your draft?',
      pending
    ),
    t('userlayers.discard-button', 'Discard')
  )
  if (!sure) return
  ws.tools.select(null)
  await ws.run(t('userlayers.discarding', 'Discarding'), () => ws.store.discard())
}

/** Everything you changed is saved: the history and the situations are made of saved
 * changes. A draft stays one (`draft`: what to say then). */
export async function allSaved({ sender, store }: Workspace, draft: string): Promise<boolean> {
  if (sender.draft && store.unsavedCount) {
    void tell(draft)
    return false
  }
  if (await sender.publish()) return true
  void tell(
    t(
      'userlayers.not-sent-yet',
      "Your last changes haven't reached the server yet: try again once they have."
    )
  )
  return false
}
