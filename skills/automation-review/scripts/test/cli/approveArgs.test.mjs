import { describe, expect, it } from 'vitest'
import { parseApproveArgs, parseHandoffArgs } from '../../lib/cli/approveArgs.mjs'

const CASE = 'reporteditor:2026-11-18:wdio-jenkins:J:TC1'

describe('parseApproveArgs', () => {
  it('reads --run, --case, --for, --note and the --cluster flag', () => {
    expect(parseApproveArgs(['--run', '/r', '--case', CASE, '--for', 'diagnose', '--note', 'yes, diagnose it'])).toEqual({
      ok: true, args: { run: '/r', case: CASE, for: 'diagnose', note: 'yes, diagnose it', cluster: false, minutes: null },
    })
    expect(parseApproveArgs(['--run', '/r', '--case', CASE, '--for', 'jira', '--note', 'ok', '--minutes', '12.5']).args.minutes).toBe('12.5')
    expect(parseApproveArgs(['--run', '/r', '--case', CASE, '--for', 'jira', '--note', 'ok', '--minutes', '-3']).errors).toEqual(['--minutes must be a non-negative number'])
    expect(parseApproveArgs(['--cluster', '--run', '/r', '--case', CASE, '--for', 'jira', '--note', 'file it']).args.cluster).toBe(true)
  })

  it('takes --for fix (SPEC-actions F3)', () => {
    expect(parseApproveArgs(['--run', '/r', '--case', CASE, '--for', 'fix', '--note', 'fix it']).args.for).toBe('fix')
  })

  it('a note may start with -- (the owner words are free text)', () => {
    expect(parseApproveArgs(['--run', '/r', '--case', CASE, '--for', 'hand-action', '--note', '--save is fine']).args.note).toBe('--save is fine')
  })

  it.each([
    [[], ['--run is required', '--case is required', '--for is required', '--note is required']],
    [['--run', '/r', '--case', CASE, '--for', 'deploy', '--note', 'x'], ['--for must be diagnose, jira, hand-action or fix']],
    [['--run', '/r', '--case', CASE, '--for', 'jira', '--note', '   '], ['--note must be the owner\'s own words (not empty)']],
    [['--run', '/r', '--case', CASE, '--for', 'jira', '--note', 'x', '--bogus'], ['unknown argument --bogus']],
    [['--run', '--case', CASE, '--for', 'jira', '--note', 'x'], ['--run needs a value', '--run is required']],
  ])('%j → errors', (argv, errors) => {
    expect(parseApproveArgs(argv)).toEqual({ ok: false, errors })
  })
})

describe('parseHandoffArgs', () => {
  it('handoff status --run <dir>', () => {
    expect(parseHandoffArgs(['status', '--run', '/r'])).toEqual({ ok: true, verb: 'status', args: { run: '/r' } })
  })

  it.each([
    [[], ['handoff needs a verb: status']],
    [['send', '--run', '/r'], ['unknown handoff verb send (status only)']],
    [['status'], ['--run is required']],
    [['status', '--run', '/r', '--x'], ['unknown argument --x']],
  ])('%j → errors', (argv, errors) => {
    expect(parseHandoffArgs(argv)).toEqual({ ok: false, errors })
  })
})
