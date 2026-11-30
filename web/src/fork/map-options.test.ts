// The fork's map options (index.ts, forkMapOptions).
import { expect, test } from 'vitest'
import { forkMapOptions } from './index.ts'

test('tiles past their last zoom are enlarged, not cut (MapLibre 6 defaults to cutting)', () => {
  const options = forkMapOptions()
  // Present and undefined: spread over MapLibre's defaults, it replaces their 4.
  expect('zoomLevelsToOverscale' in options).toBe(true)
  expect(options.zoomLevelsToOverscale).toBeUndefined()
})
