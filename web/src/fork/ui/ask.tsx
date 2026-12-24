// Fork: asking or telling the person something, in a window in the middle of the
// screen (ui/modal.tsx), never the browser's own boxes at the top (window.confirm,
// prompt, alert): a question before something that can't be undone, a text to type (a
// name, a password), a message. Their buttons say what each does, the main one last;
// closing the window (×, Escape, a click beside) is "no", "nothing" or "OK".
import { type FormEvent, useState } from 'react'
import { t } from '../core/i18n.ts'
import { showModal } from './modal.tsx'

/** Asks; true if the person chose `confirm`. */
export function askToConfirm(
  title: string,
  message: string,
  confirm: string,
  cancel = t('panel.cancel', 'Cancel')
): Promise<boolean> {
  return new Promise((answer) => {
    const question = showModal(title, (close) => (
      <>
        <p>{message}</p>
        <div className="oim-ask-buttons">
          <button type="button" className="oim-button" onClick={close}>
            {cancel}
          </button>
          <button
            type="button"
            className="oim-button primary"
            autoFocus
            onClick={() => {
              answer(true)
              close()
            }}
          >
            {confirm}
          </button>
        </div>
      </>
    ))
    // Closed any other way, or by Cancel: no (an answer already given stays).
    void question.closed.then(() => answer(false))
  })
}

/** Asks for a text (a name), `initial` typed in and selected; null if not given. */
export function askForText(
  title: string,
  label: string,
  initial = '',
  confirm = t('panel.ok', 'OK')
): Promise<string | null> {
  return askInField(title, { label, initial, confirm, type: 'text' })
}

/** Asks for a new password (not shown as it's typed); null if not given. */
export function askForPassword(title: string, label: string): Promise<string | null> {
  return askInField(title, { label, initial: '', confirm: t('panel.ok', 'OK'), type: 'password' })
}

interface FieldQuestion {
  label: string
  initial: string
  confirm: string
  type: 'text' | 'password'
}

function askInField(title: string, question: FieldQuestion): Promise<string | null> {
  return new Promise((answer) => {
    const shown = showModal(title, (close) => (
      <FieldForm
        question={question}
        onGiven={(text) => {
          answer(text.trim() || null)
          close()
        }}
        onCancel={close}
      />
    ))
    void shown.closed.then(() => answer(null))
  })
}

interface FieldFormProps {
  question: FieldQuestion
  onGiven: (text: string) => void
  onCancel: () => void
}

function FieldForm({ question, onGiven, onCancel }: FieldFormProps) {
  const [text, setText] = useState(question.initial)
  const give = (event: FormEvent) => {
    event.preventDefault()
    onGiven(text)
  }
  return (
    <form onSubmit={give}>
      <label className="oim-ask-text">
        {question.label}
        <input
          type={question.type}
          autoComplete={question.type === 'password' ? 'new-password' : 'off'}
          autoFocus
          value={text}
          onChange={(event) => setText(event.target.value)}
          onFocus={(event) => event.target.select()}
        />
      </label>
      <div className="oim-ask-buttons">
        <button type="button" className="oim-button" onClick={onCancel}>
          {t('panel.cancel', 'Cancel')}
        </button>
        <button type="submit" className="oim-button primary">
          {question.confirm}
        </button>
      </div>
    </form>
  )
}

/** Tells the person something; settles once they've closed it. */
export function tell(message: string, title = t('panel.note', 'Note')): Promise<void> {
  const note = showModal(title, (close) => (
    <>
      <p>{message}</p>
      <div className="oim-ask-buttons">
        <button type="button" className="oim-button primary" autoFocus onClick={close}>
          {t('panel.ok', 'OK')}
        </button>
      </div>
    </>
  ))
  return note.closed
}
