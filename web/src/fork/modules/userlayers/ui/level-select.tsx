// Fork: what someone, or a linked computer, may do to a layer (sharing.tsx).
import { t } from '../../../core/i18n.ts'

export type Level = 'view' | 'modify' | null

interface LevelSelectProps {
  /** Whose. */
  name: string
  level: Level
  onChange: (level: Level) => void
}

export function LevelSelect({ name, level, onChange }: LevelSelectProps) {
  return (
    <select
      aria-label={name}
      value={level ?? ''}
      onChange={(event) => onChange((event.target.value || null) as Level)}
    >
      <option value="">{t('userlayers.share-none', 'No access')}</option>
      <option value="view">{t('userlayers.share-view', 'Can view')}</option>
      <option value="modify">{t('userlayers.share-modify', 'Can change')}</option>
    </select>
  )
}
