// Evidence on disk and the closed INCONCLUSIVE reason list (SPEC-hand-check F1, owner decision 3).
import { describe, expect, it } from 'vitest'
import { AGENT_INCONCLUSIVE_REASONS, evidenceErrors, gapField } from '../../lib/hand/evidence.mjs'

const attempt = (n, outcome = 'expected', screenshot = `attempt-${n}.png`) => ({ n, outcome, observation: 'seen', screenshot })
const log = (n, outcome = 'expected') => ({
  n, startedAt: '2026-11-20T01:00:00Z', endedAt: '2026-11-20T01:02:00Z', outcome,
  steps: [{ action: 'open the openUrl', url: 'https://lib.test/L/app/config/X', observation: 'Library home shown' }],
})
const LOGS = { 'attempt-1.json': log(1), 'attempt-2.json': log(2), 'attempt-3.json': log(3) }
const FILES = ['attempt-1.png', 'attempt-2.png', 'attempt-3.png', 'attempt-1.json', 'attempt-2.json', 'attempt-3.json', 'REPRO.md']
const pass = (over = {}) => ({ verdict: 'PASS', attempts: [attempt(1), attempt(2), attempt(3)], ...over })
const errorsOf = (out, { files = FILES, logs = LOGS } = {}) => evidenceErrors(out, { maxAttempts: 3, files, logs })

describe('PASS / FAIL need one attempt log per attempt and REPRO.md', () => {
  it('a FAIL that stopped at attempt 1 needs only attempt-1.json', () => {
    const fail = { verdict: 'FAIL PRODUCT', attempts: [attempt(1, 'not-expected')] }
    expect(errorsOf(fail, { files: ['attempt-1.png', 'attempt-1.json', 'REPRO.md'], logs: { 'attempt-1.json': log(1, 'not-expected') } })).toEqual([])
  })

  it('accepts the full evidence', () => {
    expect(errorsOf(pass())).toEqual([])
  })

  it('a missing attempt log is missing evidence', () => {
    const { 'attempt-2.json': _, ...logs } = LOGS
    const errors = errorsOf(pass(), { files: FILES.filter((f) => f !== 'attempt-2.json'), logs })
    expect(errors[0]).toBe('missing evidence')
    expect(errors).toContain('evidence: attempt-2.json does not exist')
  })

  it('a missing REPRO.md is missing evidence', () => {
    const errors = errorsOf(pass({ verdict: 'FAIL PRODUCT' }), { files: FILES.filter((f) => f !== 'REPRO.md') })
    expect(errors).toEqual(['missing evidence', 'evidence: REPRO.md does not exist'])
  })

  it.each([
    ['not JSON', null, 'attempt-1.json: must be a JSON object'],
    ['a wrong n', { ...log(1), n: 2 }, 'attempt-1.json: n must be 1'],
    ['no steps', { ...log(1), steps: 'clicked' }, 'attempt-1.json: steps must be a list of { action, url, observation }'],
    ['a step without an action', { ...log(1), steps: [{ url: null, observation: 'x' }] }, 'attempt-1.json: steps must be a list of { action, url, observation }'],
    ['another outcome than the output', log(1, 'not-expected'), 'attempt-1.json: outcome must match attempts[0].outcome'],
  ])('an attempt log with %s is invalid', (_, bad, message) => {
    expect(errorsOf(pass(), { logs: { ...LOGS, 'attempt-1.json': bad } })).toEqual([message])
  })
})

// #1267 (owner decision A, 2026-11-26): the CLI is the clock. The agent has none, so its times are
// optional and never an error (hand-resume fills them from the evidence file mtimes).
describe('attempt times are the CLI\'s, not the agent\'s', () => {
  const { startedAt: _s, endedAt: _e, ...untimed } = log(1)
  it.each([
    ['no times', untimed],
    ['empty times', { ...log(1), startedAt: '', endedAt: '' }],
    ['guessed words', { ...log(1), startedAt: 'approximately 06:35', endedAt: 'rough placeholder' }],
    ['non-string times', { ...log(1), startedAt: 635, endedAt: null }],
  ])('an attempt log with %s stands', (_, timeless) => {
    expect(errorsOf(pass(), { logs: { ...LOGS, 'attempt-1.json': timeless } })).toEqual([])
  })

  it('host unreachable: a probe log without times stands', () => {
    const out = { verdict: 'INCONCLUSIVE (host unreachable)', attempts: [] }
    expect(errorsOf(out, { files: ['attempt-1.json'], logs: { 'attempt-1.json': { ...untimed, outcome: 'blocked' } } })).toEqual([])
  })
})

describe('the closed INCONCLUSIVE reason list', () => {
  it('names the agent reasons', () => {
    expect(AGENT_INCONCLUSIVE_REASONS).toEqual(['host unreachable', 'login rejected', 'setup failed: <status>', 'unresolved <field>'])
  })

  it('host unreachable needs the probe result in attempt-1.json', () => {
    const out = { verdict: 'INCONCLUSIVE (host unreachable)', attempts: [] }
    expect(errorsOf(out, { files: ['attempt-1.json'], logs: { 'attempt-1.json': log(1, 'blocked') } })).toEqual([])
    expect(errorsOf(out, { files: [], logs: {} })[0]).toBe('missing evidence')
  })

  it('login rejected needs a screenshot', () => {
    const out = { verdict: 'INCONCLUSIVE (login rejected)', attempts: [{ n: 1, outcome: 'blocked', observation: 'error shown', screenshot: 'attempt-1.png' }] }
    expect(errorsOf(out)).toEqual([])
    expect(errorsOf({ ...out, attempts: [{ ...out.attempts[0], screenshot: null }] })[0]).toBe('missing evidence')
  })

  it('setup failed needs setup.log.json', () => {
    const out = { verdict: 'INCONCLUSIVE (setup failed: login 401)', attempts: [] }
    expect(errorsOf(out, { files: ['setup.log.json'], logs: {} })).toEqual([])
    expect(errorsOf(out, { files: [], logs: {} })[0]).toBe('missing evidence')
  })

  it('unresolved <field> is a tool gap: allowed, and named', () => {
    expect(errorsOf({ verdict: 'INCONCLUSIVE (unresolved openUrl)', attempts: [] }, { files: [], logs: {} })).toEqual([])
    expect(gapField('INCONCLUSIVE (unresolved openUrl)')).toBe('openUrl')
    expect(gapField('INCONCLUSIVE (unresolved step 2)')).toBe('step 2')
    expect(gapField('PASS')).toBeNull()
  })

  it('any other INCONCLUSIVE reason is refused', () => {
    expect(errorsOf({ verdict: 'INCONCLUSIVE (mixed attempts)', attempts: [] })).toEqual(['verdict: INCONCLUSIVE needs a listed reason: host unreachable, login rejected, setup failed: status, unresolved field'])
  })

  it('a dispatched check never ends BLOCKED', () => {
    expect(errorsOf({ verdict: 'BLOCKED (owner stop)', attempts: [] })).toEqual(['verdict: a dispatched check ends PASS, FAIL PRODUCT, FAIL SCRIPT or INCONCLUSIVE with a listed reason'])
  })
})
