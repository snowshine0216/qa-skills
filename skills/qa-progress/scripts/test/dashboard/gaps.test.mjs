import { it, expect } from 'vitest'
import { reviewGaps } from '../../lib/dashboard/gaps.mjs'
it('groups repeated gaps once, retains affected keys and gives a verification/source-contract action', () => {
  const sources = [{ id: 'snapshot', gaps: [
    { sourceId: 'rca-stages', code: 'source-contract-unavailable', key: 'SYN-1' },
    { sourceId: 'rca-stages', code: 'source-contract-unavailable', key: 'SYN-2' }] }]
  const rows = ['SYN-3', 'SYN-4'].map(key => ({ key, stream: 'rtt', eventTime: null, intakeSourceId: 'snapshot' }))
  const gaps = reviewGaps(sources, rows)
  expect(gaps).toHaveLength(2)
  expect(gaps.find(gap => gap.code === 'verification-event-time-missing')).toMatchObject({ keys: ['SYN-3', 'SYN-4'],
    action: 'Locate authoritative ai-verify reason-comment/history timestamp; otherwise retain unknown.' })
  expect(gaps.find(gap => gap.sourceId === 'rca-stages')).toMatchObject({ keys: ['SYN-1', 'SYN-2'], action: expect.stringContaining('#1141') })
})
