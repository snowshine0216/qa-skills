// The Schedule panel's server side (SPEC-scheduler "Owner change 2026-11-19", "F2"), pure parts: the row
// shown per profile, the POST body check and the automation-review CLI argv.
import { describe, expect, it } from 'vitest'
import { checkScheduleBody, scheduleRow, setArgv, statusArgv } from '../../lib/ui/scheduleApi.mjs'

const status = (over = {}) => ({
  apiVersion: 'automation-review/v1', exitCode: 0, command: 'schedule status', profile: 'afternoon', timeZone: 'Asia/Shanghai',
  settings: { enabled: true, days: ['mon', 'wed', 'fri'], at: '13:30' }, settingsFrom: 'default',
  trigger: 'grok-bot', lastFire: { at: '2026-11-19T07:00:01Z', source: 'fires', trigger: 'grok-bot', state: 'skipped', reason: 'not-due', session: null, runId: null }, program: '/r/scheduled.sh', programExists: false,
  latestSlot: '2026-11-18T05:30:00Z', nextSlot: '2026-11-20T05:30:00Z',
  scheduleLog: { path: '/r/schedule-log.jsonl', lines: [{ slot: '2026-11-18T05:30:00Z', state: 'skipped', reason: 'not-due' }], invalid: 0 },
  note: 'scheduled.sh not found', ...over,
})

describe('scheduleRow', () => {
  it('keeps what the panel shows: settings, the trigger and its last fire (F2), scheduled.sh present, next slot, last lines', () => {
    expect(scheduleRow(status())).toEqual({
      profile: 'afternoon', timeZone: 'Asia/Shanghai', settings: { enabled: true, days: ['mon', 'wed', 'fri'], at: '13:30' }, settingsFrom: 'default',
      trigger: 'grok-bot', lastFire: { at: '2026-11-19T07:00:01Z', source: 'fires', trigger: 'grok-bot', state: 'skipped', reason: 'not-due', session: null, runId: null }, scheduledShPresent: false, nextSlot: '2026-11-20T05:30:00Z',
      lastLines: [{ slot: '2026-11-18T05:30:00Z', state: 'skipped', reason: 'not-due' }],
    })
  })

  it('leaves out local paths (a LAN viewer reads this route)', () => {
    expect(JSON.stringify(scheduleRow(status()))).not.toMatch(/\/h\/|\/r\//)
  })

  it('a failed status is a row with the error, not a crash', () => {
    expect(scheduleRow({ exitCode: 1, command: 'schedule', error: 'INVALID_SCHEDULE_SETTINGS', path: '/r/x', errors: ['L1: bad'] }, 'afternoon'))
      .toEqual({ profile: 'afternoon', error: 'INVALID_SCHEDULE_SETTINGS', errors: ['L1: bad'] })
  })
})

describe('checkScheduleBody', () => {
  const profiles = ['afternoon', 'reporteditor']
  const body = (over = {}) => ({ profile: 'afternoon', enabled: true, days: ['tue', 'thu'], at: '14:00', ...over })

  it('a valid body → the profile and its settings (days in week order)', () => {
    expect(checkScheduleBody(body({ days: ['thu', 'tue'] }), profiles)).toEqual({ ok: true, profile: 'afternoon', settings: { enabled: true, days: ['tue', 'thu'], at: '14:00' } })
  })

  it('an unknown profile is 404; a missing one is 400', () => {
    expect(checkScheduleBody(body({ profile: 'nope' }), profiles)).toEqual({ ok: false, status: 404, error: 'UNKNOWN_PROFILE' })
    expect(checkScheduleBody(body({ profile: undefined }), profiles)).toMatchObject({ ok: false, status: 400, error: 'INVALID_SETTINGS' })
  })

  it.each([
    [{ enabled: 'yes' }, 'enabled: must be a boolean'],
    [{ days: ['mon', 'funday'] }, 'days: must be a list of'],
    [{ days: [] }, 'days: must name at least one weekday when enabled'],
    [{ at: '25:00' }, 'at: must be HH:MM'],
  ])('%j → 400 with the validator error (%s)', (over, message) => {
    const out = checkScheduleBody(body(over), profiles)
    expect(out).toMatchObject({ ok: false, status: 400, error: 'INVALID_SETTINGS' })
    expect(out.errors.join('; ')).toContain(message)
  })

  it('off with no weekday is valid', () => {
    expect(checkScheduleBody(body({ enabled: false, days: [] }), profiles)).toMatchObject({ ok: true, settings: { enabled: false, days: [] } })
  })

  it('a body that is not an object is 400', () => {
    expect(checkScheduleBody([], profiles)).toMatchObject({ ok: false, status: 400 })
  })
})

describe('the CLI argv', () => {
  it('status --profile p', () => {
    expect(statusArgv('afternoon')).toEqual(['status', '--profile', 'afternoon'])
  })

  it('set passes every field and --by scorecard', () => {
    expect(setArgv('afternoon', { enabled: true, days: ['tue', 'thu'], at: '14:00' }))
      .toEqual(['set', '--profile', 'afternoon', '--enable', '--at', '14:00', '--days', 'tue,thu', '--by', 'scorecard'])
  })

  it('off with no weekday keeps the earlier days (the CLI takes no empty --days)', () => {
    expect(setArgv('afternoon', { enabled: false, days: [], at: '13:30' }))
      .toEqual(['set', '--profile', 'afternoon', '--disable', '--at', '13:30', '--by', 'scorecard'])
  })
})
