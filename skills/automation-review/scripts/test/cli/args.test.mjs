import { describe, it, expect } from 'vitest'
import { RUN_USAGE, parseResumeArgs, parseRunArgs } from '../../lib/cli/args.mjs'

describe('parseRunArgs', () => {
  it('reads --profile, --date, --dry-run and --no-judge', () => {
    expect(parseRunArgs(['--profile', 'reporteditor', '--date', '2026-11-18', '--dry-run', '--no-judge'])).toEqual({
      ok: true, args: { profile: 'reporteditor', date: '2026-11-18', platformVersion: null, allowPending: false, dryRun: true, noJudge: true },
    })
  })

  it('reads --platform-version <v> and --allow-pending (SPEC D2)', () => {
    expect(parseRunArgs(['--profile', 'libraryhome', '--platform-version', '11.6.1200.0162', '--allow-pending']).args)
      .toEqual({ profile: 'libraryhome', date: null, platformVersion: '11.6.1200.0162', allowPending: true, dryRun: false, noJudge: false })
    expect(parseRunArgs(['--profile', 'libraryhome', '--platform-version']).errors.join()).toMatch(/--platform-version needs a value/)
  })

  it('the usage says a manual run never waits and what --allow-pending is for', () => {
    expect(RUN_USAGE).toContain('[--platform-version <v>] [--allow-pending]')
  })

  it('defaults date to null, dryRun and noJudge to false', () => {
    expect(parseRunArgs(['--profile', 'afternoon']).args).toEqual({ profile: 'afternoon', date: null, platformVersion: null, allowPending: false, dryRun: false, noJudge: false })
  })

  it.each([
    [[], /--profile is required/],
    [['--profile'], /--profile needs a value/],
    [['--profile', 'x', '--date', '2026-13-40'], /--date must be YYYY-MM-DD/],
    [['--profile', 'x', '--bogus'], /unknown argument --bogus/],
  ])('%j is a usage error', (argv, message) => {
    const out = parseRunArgs(argv)
    expect(out.ok).toBe(false)
    expect(out.errors.join('\n')).toMatch(message)
  })
})

describe('parseResumeArgs', () => {
  it('reads --run <dir>', () => {
    expect(parseResumeArgs(['--run', '/data/output/automation-review/reporteditor/2026-11-18'])).toEqual({
      ok: true, args: { run: '/data/output/automation-review/reporteditor/2026-11-18', finalize: false },
    })
  })

  it('reads --finalize', () => {
    expect(parseResumeArgs(['--run', '/d', '--finalize'])).toEqual({ ok: true, args: { run: '/d', finalize: true } })
  })

  it.each([
    [[], /--run is required/],
    [['--run'], /--run needs a value/],
    [['--run', '/x', '--bogus'], /unknown argument --bogus/],
  ])('%j is a usage error', (argv, message) => {
    const out = parseResumeArgs(argv)
    expect(out.ok).toBe(false)
    expect(out.errors.join('\n')).toMatch(message)
  })
})
