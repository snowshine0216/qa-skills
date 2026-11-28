import { describe, expect, it } from 'vitest'
import { windowsOf } from '../../lib/metrics/windows.mjs'

const stamp = (skill, startedAt, endedAt, over = {}) => ({ sessionId: 's1', runtime: 'claude', skill, startedAt, endedAt, ...over })

describe('windowsOf', () => {
  it('keeps run, hand and fix windows of one session when they do not overlap', () => {
    const w = windowsOf([stamp('automation-review', '2026-11-26T04:00:00Z', '2026-11-26T04:10:00Z'), stamp('automation-review-hand', '2026-11-26T05:00:00Z', '2026-11-26T05:30:00Z'), stamp('automation-review-fix', '2026-11-26T06:00:00Z', '2026-11-26T06:20:00Z', { fixCaseId: 'c' })])
    expect(w.map((x) => x.role)).toEqual(['run', 'hand', 'fix'])
  })

  it('drops a lower-priority window of the same session that overlaps a run window, so no cost is counted twice', () => {
    const w = windowsOf([stamp('automation-review', '2026-11-26T04:00:00Z', '2026-11-26T06:00:00Z'), stamp('automation-review-hand', '2026-11-26T05:00:00Z', '2026-11-26T05:30:00Z')])
    expect(w.map((x) => x.role)).toEqual(['run'])
  })

  it('records the filing stage and ignores stamps with no session id', () => {
    expect(windowsOf([stamp('automation-review-file', '2026-11-26T04:00:00Z', '2026-11-26T04:10:00Z')]).map((window) => window.role)).toEqual(['file'])
    expect(windowsOf([{ skill: 'automation-review', startedAt: '2026-11-26T04:00:00Z' }])).toEqual([])
  })
})
