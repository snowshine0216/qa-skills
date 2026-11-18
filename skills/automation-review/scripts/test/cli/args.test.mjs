import { describe, it, expect } from 'vitest'
import { parseRunArgs } from '../../lib/cli/args.mjs'

describe('parseRunArgs', () => {
  it('reads --profile, --date and --dry-run', () => {
    expect(parseRunArgs(['--profile', 'reporteditor', '--date', '2026-11-18', '--dry-run'])).toEqual({
      ok: true, args: { profile: 'reporteditor', date: '2026-11-18', dryRun: true },
    })
  })

  it('defaults date to null and dryRun to false', () => {
    expect(parseRunArgs(['--profile', 'afternoon']).args).toEqual({ profile: 'afternoon', date: null, dryRun: false })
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
