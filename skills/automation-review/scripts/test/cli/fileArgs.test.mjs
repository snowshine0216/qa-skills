import { describe, expect, it } from 'vitest'
import { FILE_USAGE, parseFileArgs } from '../../lib/cli/fileArgs.mjs'

const CASE = 'reporteditor:2026-11-18:wdio-jenkins:J:TC1'

describe('parseFileArgs (run.sh file --run <dir> --case <caseId>)', () => {
  it('reads --run and --case', () => {
    expect(parseFileArgs(['--run', '/r', '--case', CASE])).toEqual({ ok: true, args: { run: '/r', case: CASE, status: null, reason: null } })
  })

  it.each([
    [[], ['--run is required', '--case is required']],
    [['--run', '/r'], ['--case is required']],
    [['--run', '/r', '--case', CASE, '--post'], ['unknown argument --post']],
    [['--run', '--case', CASE], ['--run needs a value', '--run is required']],
  ])('%j → errors', (argv, errors) => {
    expect(parseFileArgs(argv)).toEqual({ ok: false, errors })
  })

  it('has a usage line', () => {
    expect(FILE_USAGE).toBe('run.sh file --run <run folder> --case <caseId> [--status failed --reason "<words>"]')
  })
})
