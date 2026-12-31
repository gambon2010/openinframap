// Fork: a button copying a text, saying whether it did.
import { type ReactNode, useState } from 'react'
import { t } from '../core/i18n.ts'

interface CopyButtonProps {
  text: string
  /** What it says at first. */
  children: ReactNode
  /** What it says once copied. */
  copied?: string
}

export function CopyButton({ text, children, copied = t('copy.copied', 'Copied') }: CopyButtonProps) {
  const [said, setSaid] = useState<string | null>(null)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setSaid(copied)
    } catch {
      // Refused by the browser, or not a secure page (no clipboard at all).
      setSaid(t('copy.refused', 'Copying refused by the browser'))
    }
  }
  return (
    <button type="button" className="oim-button" onClick={() => void copy()}>
      {said ?? children}
    </button>
  )
}
