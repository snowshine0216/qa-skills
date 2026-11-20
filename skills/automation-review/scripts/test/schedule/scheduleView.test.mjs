// Pure helpers behind `schedule status` / `schedule set`.
import { describe, expect, it } from 'vitest'
import { lastFire, nextSettings, profileDefaults, programNote, tailScheduleLog } from '../../lib/schedule/scheduleView.mjs'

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

  it('programNote speaks only when scheduled.sh is missing, and names the Grok bot (F2), not a LaunchAgent', () => {
    expect(programNote('/r/scheduled.sh', true)).toEqual({})
    expect(programNote('/r/scheduled.sh', false).note).toContain('/r/scheduled.sh')
    expect(programNote('/r/scheduled.sh', false).note).toContain('Grok bot')
    expect(programNote('/r/scheduled.sh', false).note).not.toContain('LaunchAgent')
  })

  it('lastFire: the newer of the last schedule-log line and the last fire-log line, by startedAt, no local paths', () => {
    const line = (startedAt, over = {}) => ({ slot: '2026-11-16T05:30:00Z', profile: 'afternoon', runId: null, session: null, startedAt, endedAt: startedAt, state: 'skipped', exitCode: 0, ...over })
    const logged = line('2026-11-16T05:30:05Z', { session: 'B', state: 're-rendered', runId: 'afternoon:2026-11-16', trigger: 'grok-bot' })
    const quiet = line('2026-11-16T09:00:01Z', { reason: 'not-due', trigger: 'grok-bot' })
    expect(lastFire(logged, quiet)).toEqual({ at: '2026-11-16T09:00:01Z', source: 'fires', trigger: 'grok-bot', state: 'skipped', reason: 'not-due', session: null, runId: null })
    expect(lastFire(logged, null)).toEqual({ at: '2026-11-16T05:30:05Z', source: 'schedule-log', trigger: 'grok-bot', state: 're-rendered', session: 'B', runId: 'afternoon:2026-11-16' })
    expect(lastFire(line('2026-11-17T00:00:00Z'), quiet)).toMatchObject({ source: 'schedule-log', trigger: null })
    expect(lastFire(null, null)).toBeNull()
  })

  it('tailScheduleLog: the last valid lines of the profile, counting invalid ones; no file is no lines', () => {
    const line = (slot, profile = 'afternoon') => JSON.stringify({ slot, profile, runId: null, session: null, startedAt: slot, endedAt: slot, state: 'skipped', exitCode: 0 })
    const text = [line('2026-11-16T05:30:00Z'), '{}', line('2026-11-18T05:30:00Z', 'reporteditor'), line('2026-11-18T05:30:00Z'), ''].join('\n')
    expect(tailScheduleLog(text, 'afternoon', 1)).toEqual({ lines: [JSON.parse(line('2026-11-18T05:30:00Z'))], invalid: 1 })
    expect(tailScheduleLog(null, 'afternoon')).toEqual({ lines: [], invalid: 0 })
  })
})
