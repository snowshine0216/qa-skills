import { describe, it, expect } from 'vitest'
import { parseResumeArgs, parseRunArgs } from '../../lib/cli/args.mjs'

describe('parseRunArgs', () => {
  it('reads --profile, --date, --dry-run and --no-judge', () => {
    expect(parseRunArgs(['--profile', 'reporteditor', '--date', '2026-11-18', '--dry-run', '--no-judge'])).toEqual({
      ok: true, args: { profile: 'reporteditor', date: '2026-11-18', dryRun: true, noJudge: true },
    })
  })

  it('defaults date to null, dryRun and noJudge to false', () => {
    expect(parseRunArgs(['--profile', 'afternoon']).args).toEqual({ profile: 'afternoon', date: null, dryRun: false, noJudge: false })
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
