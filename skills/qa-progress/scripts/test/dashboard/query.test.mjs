import { it, expect } from 'vitest'
import { periodWindow } from '../../lib/dashboard/query.mjs'
it('rejects impossible calendar dates and supports Shanghai week/month/quarter boundaries', () => {
  expect(() => periodWindow('daily', '2026-02-31')).toThrow('INVALID_PERIOD')
  expect(periodWindow('week', '2026-10-26').start).toBe('2026-10-25T16:00:00.000Z')
  expect(periodWindow('month', '2026-10-26').end).toBe('2026-10-31T16:00:00.000Z')
  expect(periodWindow('quarter', '2026-10-26').end).toBe('2026-12-31T16:00:00.000Z')
})
