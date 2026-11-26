import { describe, expect, it } from 'vitest'
import { HAND_RESUME_USAGE, HAND_USAGE, parseHandArgs, parseHandResumeArgs } from '../../lib/cli/handArgs.mjs'

describe('parseHandArgs', () => {
  it('takes --run; --include-cleared is off unless given (#1263)', () => {
    expect(parseHandArgs(['--run', '/r'])).toEqual({ ok: true, args: { run: '/r', includeCleared: false } })
  })

  it('--include-cleared opts in to checking calls a CI pass cleared, in any position', () => {
    expect(parseHandArgs(['--run', '/r', '--include-cleared'])).toEqual({ ok: true, args: { run: '/r', includeCleared: true } })
    expect(parseHandArgs(['--include-cleared', '--run', '/r'])).toEqual({ ok: true, args: { run: '/r', includeCleared: true } })
  })

  it('refuses --finalize, an unknown argument and a missing --run', () => {
    expect(parseHandArgs(['--run', '/r', '--finalize'])).toEqual({ ok: false, errors: ['unknown argument --finalize (hand-resume takes it)'] })
    expect(parseHandArgs(['--run', '/r', '--other'])).toEqual({ ok: false, errors: ['unknown argument --other'] })
    expect(parseHandArgs(['--include-cleared'])).toEqual({ ok: false, errors: ['--run is required'] })
  })

  it('the usage names the flag', () => {
    expect(HAND_USAGE).toBe('run.sh hand --run <run folder> [--include-cleared]')
  })
})

describe('parseHandResumeArgs', () => {
  it('takes --run and --finalize, not --include-cleared', () => {
    expect(parseHandResumeArgs(['--run', '/r', '--finalize'])).toEqual({ ok: true, args: { run: '/r', finalize: true } })
    expect(parseHandResumeArgs(['--run', '/r', '--include-cleared'])).toEqual({ ok: false, errors: ['unknown argument --include-cleared'] })
    expect(HAND_RESUME_USAGE).toBe('run.sh hand-resume --run <run folder> [--finalize]')
  })
})
