import { expect, it } from 'vitest'
import { staleCorrections } from '../../../lib/dashboard/queue/corrections.mjs'
import { projectCalendar } from '../../../lib/dashboard/calendar/projection.mjs'
import { calendarRange } from '../../../lib/dashboard/calendar/dates.mjs'

// M4: a correction whose raw source value changed after it was saved is a to-do (record-conflict.mjs `conflict.active`).
const record = (id, conflict) => ({ id, key: id.toUpperCase(), stream: 'rtt', kind: 'verification', conflict })
const changed = { active: true, reason: 'raw-value-changed', baselineRawValue: 'ai-verify-pass', rawValue: 'ai-verify-failed', effectiveValue: 'ai-verify-pass' }

it('keeps only active correction conflicts, with the before and after raw values', () => {
  const records = [record('a', changed), record('b', { active: false, reason: null }), record('c', undefined)]
  expect(staleCorrections(records)).toEqual([{ recordId: 'a', key: 'A', stream: 'rtt', kind: 'verification', reason: 'raw-value-changed',
    baselineRawValue: 'ai-verify-pass', rawValue: 'ai-verify-failed', effectiveValue: 'ai-verify-pass' }])
})

it('puts the stale corrections on the calendar body', () => {
  const body = projectCalendar({ records: [], sources: [], range: calendarRange('2026-10-22', '2026-10-23') })
  expect(body.corrections).toEqual([])
})
