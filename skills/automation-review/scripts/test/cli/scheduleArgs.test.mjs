// `schedule install|status|uninstall|set` argv parsing (SPEC-scheduler "Owner change 2026-11-19"). Pure.
import { describe, expect, it } from 'vitest'
import { parseScheduleArgs } from '../../lib/cli/scheduleArgs.mjs'

describe('parseScheduleArgs', () => {
  it.each(['install', 'status', 'uninstall'])('%s --profile p', (action) => {
    expect(parseScheduleArgs([action, '--profile', 'afternoon'])).toEqual({ ok: true, args: { action, profile: 'afternoon', days: null, at: null, enabled: null, by: 'cli', force: false } })
  })

  it('set takes days (any order, put in week order), a time, and enable or disable', () => {
    expect(parseScheduleArgs(['set', '--profile', 'afternoon', '--days', 'fri,mon,wed', '--at', '14:00', '--enable'])).toEqual({
      ok: true, args: { action: 'set', profile: 'afternoon', days: ['mon', 'wed', 'fri'], at: '14:00', enabled: true, by: 'cli', force: false },
    })
    expect(parseScheduleArgs(['set', '--profile', 'afternoon', '--disable']).args.enabled).toBe(false)
  })

  it('due --profile p [--force] asks the gate (T24, scheduled.sh)', () => {
    expect(parseScheduleArgs(['due', '--profile', 'afternoon'])).toEqual({ ok: true, args: { action: 'due', profile: 'afternoon', days: null, at: null, enabled: null, by: 'cli', force: false } })
    expect(parseScheduleArgs(['due', '--profile', 'afternoon', '--force']).args.force).toBe(true)
  })

  it('set records who changed it: --by cli (the default) or --by scorecard', () => {
    expect(parseScheduleArgs(['set', '--profile', 'afternoon', '--disable', '--by', 'scorecard']).args.by).toBe('scorecard')
    expect(parseScheduleArgs(['set', '--profile', 'afternoon', '--disable', '--by', 'cli']).args.by).toBe('cli')
  })

  it.each([
    [[], 'an action'],
    [['start', '--profile', 'a'], 'unknown action start'],
    [['install'], '--profile is required'],
    [['install', '--profile'], '--profile needs a value'],
    [['install', '--profile', 'a', '--days', 'mon'], '--days is only for set'],
    [['set', '--profile', 'a'], 'set needs --days, --at, --enable or --disable'],
    [['set', '--profile', 'a', '--enable', '--disable'], '--enable and --disable'],
    [['set', '--profile', 'a', '--days', 'mon,funday'], '--days: funday is not a weekday'],
    [['set', '--profile', 'a', '--days', 'mon,mon'], '--days: mon is repeated'],
    [['set', '--profile', 'a', '--days', ''], '--days needs a value'],
    [['set', '--profile', 'a', '--at', '25:00'], '--at must be HH:MM'],
    [['set', '--profile', 'a', '--disable', '--force'], '--force is only for due'],
    [['status', '--profile', 'a', '--force'], '--force is only for due'],
    [['due', '--profile', 'a', '--at', '10:00'], '--at is only for set'],
    [['due', '--profile', 'a', '--enable'], '--enable / --disable are only for set'],
    [['due'], '--profile is required'],
    [['set', '--profile', 'a', '--disable', '--by', 'robot'], '--by must be cli or scorecard'],
    [['status', '--profile', 'a', '--by', 'scorecard'], '--by is only for set'],
  ])('%j → a usage error (%s)', (argv, message) => {
    const out = parseScheduleArgs(argv)
    expect(out.ok).toBe(false)
    expect(out.errors.join('; ')).toContain(message)
  })
})
