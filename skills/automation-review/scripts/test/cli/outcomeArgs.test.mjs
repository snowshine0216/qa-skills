import { describe, it, expect } from 'vitest'
import { parseOutcomeArgs } from '../../lib/cli/outcomeArgs.mjs'

const CASE = 'reporteditor:2026-11-18:wdio-jenkins:Menubar:TC85654'
const add = (...rest) => parseOutcomeArgs(['add', '--case', CASE, '--event', 'hand-verdict', '--verdict', 'FAIL PRODUCT', '--when', '2026-11-18', ...rest])

describe('parseOutcomeArgs: outcome add', () => {
  it('reads a hand verdict done by a person, with optional --jira and --note', () => {
    expect(add('--jira', 'BCIN-10526', '--note', '--reproduced on dev')).toEqual({
      ok: true, verb: 'add',
      args: { case: CASE, event: 'hand-verdict', verdict: 'FAIL PRODUCT', when: '2026-11-18', jira: 'BCIN-10526', note: '--reproduced on dev', minutes: null },
    })
    expect(add()).toMatchObject({ ok: true, args: { jira: null, note: null, minutes: null } })
    expect(add('--minutes', '30').args.minutes).toBe('30')
    expect(add('--minutes', 'x').errors).toEqual(['--minutes must be a non-negative number'])
  })

  it.each([
    ['no verb', [], /needs a verb: add or list/],
    ['unknown verb', ['remove'], /unknown outcome verb remove/],
    ['missing required flags', ['add'], /--case is required/],
    ['an event other than hand-verdict (clearance is written by runs, known-promoted by known add)', ['add', '--case', CASE, '--event', 'clearance', '--verdict', 'PASS', '--when', '2026-11-18'], /--event must be hand-verdict/],
    ['a verdict outside the Test Bot vocabulary', ['add', '--case', CASE, '--event', 'hand-verdict', '--verdict', 'looks ok', '--when', '2026-11-18'], /--verdict must be/],
    ['a bad date', ['add', '--case', CASE, '--event', 'hand-verdict', '--verdict', 'PASS', '--when', '2026-02-30'], /--when must be YYYY-MM-DD/],
    ['a bad case id', ['add', '--case', 'TC85654', '--event', 'hand-verdict', '--verdict', 'PASS', '--when', '2026-11-18'], /--case must be a caseId/],
    ['a bad Jira key', [...['add', '--case', CASE, '--event', 'hand-verdict', '--verdict', 'PASS', '--when', '2026-11-18'], '--jira', 'see ticket'], /--jira must be a Jira key/],
    ['an empty note', [...['add', '--case', CASE, '--event', 'hand-verdict', '--verdict', 'PASS', '--when', '2026-11-18'], '--note', ' '], /--note must be/],
    ['an unknown flag', ['add', '--case', CASE, '--bogus', 'x'], /unknown argument --bogus/],
  ])('%s → usage error', (_, argv, pattern) => {
    const out = parseOutcomeArgs(argv)
    expect(out.ok).toBe(false)
    expect(out.errors.some((e) => pattern.test(e)), out.errors.join(' | ')).toBe(true)
  })
})

describe('parseOutcomeArgs: outcome list', () => {
  it('lists everything or one TC', () => {
    expect(parseOutcomeArgs(['list'])).toEqual({ ok: true, verb: 'list', args: { tc: null } })
    expect(parseOutcomeArgs(['list', '--tc', 'TC85654'])).toEqual({ ok: true, verb: 'list', args: { tc: 'TC85654' } })
  })
  it('a shorthand TC id is refused', () => {
    expect(parseOutcomeArgs(['list', '--tc', 'TC85654_*'])).toMatchObject({ ok: false, errors: [expect.stringMatching(/--tc must be a full TC id/)] })
  })
})
