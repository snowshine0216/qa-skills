// `run.sh fix` / `run.sh fix-resume` argv (SPEC-actions F5 as amended 2026-11-21): one case of one run;
// fix-resume also takes --finalize.
import { describe, expect, it } from 'vitest'
import { FIX_RESUME_USAGE, FIX_USAGE, parseFixArgs, parseFixResumeArgs } from '../../lib/cli/fixArgs.mjs'

const CASE = 'afternoon:2026-11-19:wdio-jenkins:Menubar:TC85654'

describe('parseFixArgs', () => {
  it('takes --run and --case', () => {
    expect(parseFixArgs(['--run', '/r', '--case', CASE])).toEqual({ ok: true, args: { run: '/r', case: CASE } })
    expect(FIX_USAGE).toBe('run.sh fix --run <run folder> --case <caseId>')
  })

  it.each([
    [[], ['--run is required', '--case is required']],
    [['--run', '/r', '--case', CASE, '--finalize'], ['unknown argument --finalize']],
    [['--run', '--case', CASE], ['--run needs a value', '--run is required']],
  ])('refuses %j', (argv, errors) => {
    expect(parseFixArgs(argv)).toEqual({ ok: false, errors })
  })
})

describe('parseFixResumeArgs', () => {
  it('takes --run, --case and an optional --finalize', () => {
    expect(parseFixResumeArgs(['--run', '/r', '--case', CASE])).toEqual({ ok: true, args: { run: '/r', case: CASE, finalize: false } })
    expect(parseFixResumeArgs(['--case', CASE, '--run', '/r', '--finalize'])).toEqual({ ok: true, args: { run: '/r', case: CASE, finalize: true } })
    expect(FIX_RESUME_USAGE).toBe('run.sh fix-resume --run <run folder> --case <caseId> [--finalize]')
  })

  it('needs --run and --case', () => {
    expect(parseFixResumeArgs(['--finalize'])).toEqual({ ok: false, errors: ['--run is required', '--case is required'] })
  })
})
