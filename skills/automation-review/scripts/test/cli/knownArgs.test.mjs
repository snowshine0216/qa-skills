import { describe, it, expect } from 'vitest'
import { parseKnownArgs } from '../../lib/cli/knownArgs.mjs'

describe('parseKnownArgs', () => {
  it.each([
    [['list'], { verb: 'list', args: {} }],
    [['seed', '--from', 'x-summary.json'], { verb: 'seed', args: { from: 'x-summary.json' } }],
    [['activate', 'K-0003'], { verb: 'activate', args: { id: 'K-0003', fromCase: null, anyFailure: false } }],
    [['activate', 'K-0003', '--from-case', 'reporteditor:2026-11-18:wdio-jenkins:J:TC1_01'],
      { verb: 'activate', args: { id: 'K-0003', fromCase: 'reporteditor:2026-11-18:wdio-jenkins:J:TC1_01', anyFailure: false } }],
    [['activate', 'K-0003', '--any-failure'], { verb: 'activate', args: { id: 'K-0003', fromCase: null, anyFailure: true } }],
    [['retire', 'K-0003'], { verb: 'retire', args: { id: 'K-0003' } }],
    [['add', '--from-case', 'reporteditor:2026-11-18:wdio-jenkins:J:TC1_01', '--reason', 'acceptable'],
      { verb: 'add', args: { fromCase: 'reporteditor:2026-11-18:wdio-jenkins:J:TC1_01', reason: 'acceptable', jira: null, reviewBy: null, note: null } }],
    [['add', '--from-case', 'c', '--reason', 'jira', '--jira', 'BCIN-1', '--review-by', '2027-01-31', '--note', 'Grid clips --wide'],
      { verb: 'add', args: { fromCase: 'c', reason: 'jira', jira: 'BCIN-1', reviewBy: '2027-01-31', note: 'Grid clips --wide' } }],
  ])('%j', (argv, want) => {
    expect(parseKnownArgs(argv)).toEqual({ ok: true, ...want })
  })

  it.each([
    [[], /a verb is required: list, seed, activate, add, retire/],
    [['purge'], /unknown verb purge/],
    [['list', '--x'], /list takes no arguments/],
    [['seed'], /--from is required/],
    [['seed', '--from'], /--from needs a value/],
    [['activate'], /activate needs a registry id \(K-dddd\)/],
    [['retire', 'K-12'], /retire needs a registry id \(K-dddd\)/],
    [['activate', 'K-0001', 'K-0002'], /activate takes one id/],
    [['activate', 'K-0001', '--from-case'], /--from-case needs a value/],
    [['activate', 'K-0001', '--from-case', 'c', '--any-failure'], /--from-case and --any-failure are exclusive/],
    [['activate', 'K-0001', '--bogus'], /unknown argument --bogus/],
    [['retire', 'K-0001', '--any-failure'], /retire takes one id/],
    [['add', '--reason', 'acceptable'], /--from-case is required/],
    [['add', '--from-case', 'c'], /--reason is required/],
    [['add', '--from-case', 'c', '--reason', 'acceptable', '--review-by', '2027-02-30'], /--review-by must be YYYY-MM-DD/],
    [['add', '--from-case', 'c', '--reason', 'acceptable', '--bogus', 'x'], /unknown argument --bogus/],
  ])('%j is a usage error', (argv, message) => {
    const out = parseKnownArgs(argv)
    expect(out.ok).toBe(false)
    expect(out.errors.join('\n')).toMatch(message)
  })
})
