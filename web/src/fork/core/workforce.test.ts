import { describe, expect, test } from 'vitest'
import { workforceText } from './workforce.ts'

describe('workforceText', () => {
  test("INSEE's bands as ranges; an unknown band as given; none when not known", () => {
    expect(workforceText('00')).toBe('0')
    expect(workforceText('11')).toBe('10–19')
    expect(workforceText('53')).toBe('10,000+')
    expect(workforceText('99')).toBe('99')
    expect(workforceText(null)).toBeUndefined()
  })
})
