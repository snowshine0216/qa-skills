// Schedule settings per profile (SPEC-scheduler "Owner change 2026-11-19"): { enabled, days, at },
// stored append-only in schedule-settings.jsonl. Pure: real values, no mocks.
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_DAYS, WEEKDAYS, defaultSettings, latestLine, latestSettings, settingsHistory, sortDays, validateSettings, validateSettingsLine,
} from '../settings.mjs'

const line = (over = {}) => ({
  profile: 'afternoon', enabled: true, days: ['mon', 'wed', 'fri'], at: '13:30', changedAt: '2026-11-19T08:00:00Z', by: 'cli', ...over,
})

describe('validateSettings', () => {
  it('accepts enabled weekdays at HH:MM, and a disabled profile with no days', () => {
    expect(validateSettings({ enabled: true, days: ['tue', 'sat'], at: '09:05' })).toEqual({ ok: true, errors: [] })
    expect(validateSettings({ enabled: false, days: [], at: '13:30' })).toEqual({ ok: true, errors: [] })
  })

  it.each([
    [{ enabled: 'yes' }, 'enabled'],
    [{ days: [] }, 'days'],
    [{ days: ['mon', 'mon'] }, 'days'],
    [{ days: ['Mon'] }, 'days'],
    [{ days: 'mon' }, 'days'],
    [{ enabled: false, days: ['xyz'] }, 'days'],
    [{ at: '24:00' }, 'at'],
    [{ at: '9:00' }, 'at'],
  ])('%j → an error on %s', (over, path) => {
    const out = validateSettings({ enabled: true, days: ['mon'], at: '13:30', ...over })
    expect(out.ok).toBe(false)
    expect(out.errors[0]).toMatch(new RegExp(`^${path}:`))
  })

  it('not an object', () => {
    expect(validateSettings([])).toEqual({ ok: false, errors: ['settings: must be an object'] })
  })
})

describe('validateSettingsLine', () => {
  it('a cli line and a scorecard line are valid', () => {
    expect(validateSettingsLine(line())).toEqual({ ok: true, errors: [] })
    expect(validateSettingsLine(line({ by: 'scorecard', enabled: false }))).toEqual({ ok: true, errors: [] })
  })

  it.each([
    [{ profile: 'Bad Name' }, 'profile'],
    [{ changedAt: '2026-11-19 08:00' }, 'changedAt'],
    [{ by: 'cron' }, 'by'],
    [{ days: [] }, 'days'],
  ])('%j → an error on %s', (over, path) => {
    expect(validateSettingsLine(line(over)).errors[0]).toMatch(new RegExp(`^${path}:`))
  })

  it('not an object', () => {
    expect(validateSettingsLine('x')).toEqual({ ok: false, errors: ['settingsLine: must be an object'] })
  })
})

describe('defaults and the settings in effect', () => {
  const defaults = defaultSettings('13:30')

  it('the default is enabled on Mon, Wed and Fri at the profile time', () => {
    expect(WEEKDAYS).toEqual(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])
    expect(DEFAULT_DAYS).toEqual(['mon', 'wed', 'fri'])
    expect(defaults).toEqual({ enabled: true, days: ['mon', 'wed', 'fri'], at: '13:30' })
  })

  it('no line for the profile → the default', () => {
    expect(latestSettings([], 'afternoon', defaults)).toEqual(defaults)
    expect(latestSettings([line({ profile: 'reporteditor', at: '10:00' })], 'afternoon', defaults)).toEqual(defaults)
    expect(latestLine([], 'afternoon')).toBeNull()
  })

  it('the latest line of the profile wins (by changedAt; a tie goes to the later line)', () => {
    const lines = [
      line({ days: ['tue'], changedAt: '2026-11-20T00:00:00Z' }),
      line({ days: ['sun'], changedAt: '2026-11-19T00:00:00Z' }),
      line({ profile: 'reporteditor', days: ['sat'], changedAt: '2026-11-21T00:00:00Z' }),
    ]
    expect(latestSettings(lines, 'afternoon', defaults)).toEqual({ enabled: true, days: ['tue'], at: '13:30' })
    const tie = [line({ days: ['tue'] }), line({ days: ['thu'] })]
    expect(latestSettings(tie, 'afternoon', defaults).days).toEqual(['thu'])
    expect(latestLine(tie, 'afternoon')).toEqual(tie[1])
  })

  it('settingsHistory: the profile lines oldest first, never mutating the input', () => {
    const lines = Object.freeze([line({ changedAt: '2026-11-21T00:00:00Z' }), line({ profile: 'x' }), line({ changedAt: '2026-11-20T00:00:00Z' })])
    expect(settingsHistory(lines, 'afternoon').map((l) => l.changedAt)).toEqual(['2026-11-20T00:00:00Z', '2026-11-21T00:00:00Z'])
  })

  it('sortDays puts weekdays in week order', () => {
    expect(sortDays(['fri', 'mon', 'wed'])).toEqual(['mon', 'wed', 'fri'])
  })
})
