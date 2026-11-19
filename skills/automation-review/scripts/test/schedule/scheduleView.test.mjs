// Pure helpers behind `schedule status` / `schedule set`.
import { describe, expect, it } from 'vitest'
import { nextSettings, profileDefaults, programNote, tailScheduleLog } from '../../lib/schedule/scheduleView.mjs'

describe('scheduleView', () => {
  it('profile defaults: Mon / Wed / Fri unless the profile names its own days', () => {
    expect(profileDefaults({ schedule: { at: '10:00' } })).toEqual({ enabled: true, days: ['mon', 'wed', 'fri'], at: '10:00' })
    expect(profileDefaults({ schedule: { at: '10:00', days: ['tue'] } })).toEqual({ enabled: true, days: ['tue'], at: '10:00' })
  })

  it('nextSettings changes only what set names', () => {
    const current = Object.freeze({ enabled: true, days: Object.freeze(['mon']), at: '13:30' })
    expect(nextSettings(current, { days: null, at: '14:00', enabled: null })).toEqual({ enabled: true, days: ['mon'], at: '14:00' })
    expect(nextSettings(current, { days: ['fri'], at: null, enabled: false })).toEqual({ enabled: false, days: ['fri'], at: '13:30' })
  })

  it('programNote speaks only when scheduled.sh is missing', () => {
    expect(programNote('/r/scheduled.sh', true)).toEqual({})
    expect(programNote('/r/scheduled.sh', false).note).toContain('/r/scheduled.sh')
  })

  it('tailScheduleLog: the last valid lines of the profile, counting invalid ones; no file is no lines', () => {
    const line = (slot, profile = 'afternoon') => JSON.stringify({ slot, profile, runId: null, session: null, startedAt: slot, endedAt: slot, state: 'skipped', exitCode: 0 })
    const text = [line('2026-11-16T05:30:00Z'), '{}', line('2026-11-18T05:30:00Z', 'reporteditor'), line('2026-11-18T05:30:00Z'), ''].join('\n')
    expect(tailScheduleLog(text, 'afternoon', 1)).toEqual({ lines: [JSON.parse(line('2026-11-18T05:30:00Z'))], invalid: 1 })
    expect(tailScheduleLog(null, 'afternoon')).toEqual({ lines: [], invalid: 0 })
  })
})
