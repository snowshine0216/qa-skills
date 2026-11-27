import { describe, expect, it } from 'vitest'
import { validateHandOutput } from '../../lib/hand/validate.mjs'

const RUN_DIR = '/data/run'
const SLUG = 'synth_2026-11-18_wdio-jenkins_Cluster_WDIO_TC1001_01'
const CASE_ID = 'synth:2026-11-18:wdio-jenkins:Cluster_WDIO:TC1001_01'
const shot = (n) => `${RUN_DIR}/hand/${SLUG}/attempt-${n}.png`
const FILES = ['attempt-1.png', 'attempt-2.png', 'attempt-3.png', 'attempt-1.json', 'attempt-2.json', 'attempt-3.json', 'REPRO.md']
// SPEC-hand-check F1 "Evidence on disk": one step log per attempt.
const attemptLog = (n, outcome = 'expected') => ({ n, startedAt: '2026-11-19T01:00:00Z', endedAt: '2026-11-19T01:01:00Z', outcome, steps: [{ action: 'open the URL', url: 'https://lib.test/x', observation: 'opened' }] })
const LOGS = { 'attempt-1.json': attemptLog(1), 'attempt-2.json': attemptLog(2), 'attempt-3.json': attemptLog(3) }
const attempt = (n, outcome = 'expected') => ({ n, outcome, observation: `attempt ${n} looked right`, screenshot: shot(n) })

export const output = (over = {}) => ({
  caseId: CASE_ID, verdict: 'PASS', class: null, attempts: [attempt(1), attempt(2), attempt(3)],
  actionsPerformed: [{ step: 2, action: "libraryPage.openDossier('Sales')", target: 'Sales dossier' }],
  notes: 'Total shows 42 every time.', when: '2026-11-19', jira: null, ...over,
})

const check = (out, files = FILES, logs = LOGS) => validateHandOutput(out, { caseId: CASE_ID, slug: SLUG, runDir: RUN_DIR, maxAttempts: 3, files, logs })
const firstError = (out, files) => check(out, files).errors[0]

describe('validateHandOutput: valid outputs', () => {
  it('accepts a PASS with every attempt expected and every screenshot present', () => {
    expect(check(output())).toEqual({ ok: true, errors: [] })
  })

  it('accepts run-relative screenshot paths too', () => {
    const attempts = [1, 2, 3].map((n) => ({ ...attempt(n), screenshot: `hand/${SLUG}/attempt-${n}.png` }))
    expect(check(output({ attempts })).ok).toBe(true)
  })

  it('accepts FAIL PRODUCT with class PRODUCT and a Jira key the agent was given, stopped at the first attempt that reproduced', () => {
    const logs = { 'attempt-1.json': attemptLog(1, 'not-expected') }
    expect(check(output({ verdict: 'FAIL PRODUCT', class: 'PRODUCT', jira: 'BCIN-10526', attempts: [attempt(1, 'not-expected')] }), FILES, logs).ok).toBe(true)
  })

  it('accepts a FAIL that reproduced on a later attempt, after attempts that did not', () => {
    const logs = { ...LOGS, 'attempt-2.json': attemptLog(2, 'not-expected') }
    expect(check(output({ verdict: 'FAIL SCRIPT', class: 'SCRIPT', attempts: [attempt(1), attempt(2, 'not-expected')] }), FILES, logs)).toEqual({ ok: true, errors: [] })
  })

  it('accepts a single-attempt PASS under the default limit of one attempt', () => {
    const one = validateHandOutput(output({ attempts: [attempt(1)] }), { caseId: CASE_ID, slug: SLUG, runDir: RUN_DIR, maxAttempts: 1, files: FILES, logs: LOGS })
    expect(one).toEqual({ ok: true, errors: [] })
  })

  it('accepts INCONCLUSIVE (setup failed: <status>) with fewer attempts, a blocked attempt without a screenshot and the setup log', () => {
    const failed = output({ verdict: 'INCONCLUSIVE (setup failed: create 403)', attempts: [{ n: 1, outcome: 'blocked', observation: 'hand-setup refused', screenshot: null }], actionsPerformed: [] })
    expect(check(failed, [...FILES, 'setup.log.json'])).toEqual({ ok: true, errors: [] })
  })
})

describe('validateHandOutput: evidence and verdict rules (SPEC-hand-check F1)', () => {
  it('a PASS without REPRO.md is missing evidence, after the schema checks', () => {
    expect(firstError(output(), FILES.filter((f) => f !== 'REPRO.md'))).toBe('missing evidence')
  })

  it('a dispatched check never ends BLOCKED', () => {
    const blocked = output({ verdict: 'BLOCKED (owner stop)', attempts: [{ n: 1, outcome: 'blocked', observation: 'stopped', screenshot: null }], actionsPerformed: [] })
    expect(firstError(blocked)).toBe('verdict: a dispatched check ends PASS, FAIL PRODUCT, FAIL SCRIPT or INCONCLUSIVE with a listed reason')
  })
})

describe('validateHandOutput: errors', () => {
  it.each([
    ['not an object', null, 'output: must be a JSON object'],
    ['wrong caseId', output({ caseId: 'x' }), `caseId: must be ${CASE_ID}`],
    ['unknown verdict', output({ verdict: 'LOOKS FINE' }), 'verdict: must be PASS, FAIL PRODUCT, FAIL SCRIPT, BLOCKED (reason) or INCONCLUSIVE (reason)'],
    ['SKIPPED_KNOWN is not a hand-check verdict', output({ verdict: 'SKIPPED_KNOWN (BCIN-1)' }), 'verdict: must be PASS, FAIL PRODUCT, FAIL SCRIPT, BLOCKED (reason) or INCONCLUSIVE (reason)'],
    ['markup in the reason', output({ verdict: 'BLOCKED (<b>x</b>)', attempts: [] }), 'verdict: the reason must be plain words (no angle brackets, braces, pipes or line breaks)'],
    ['FAIL without class', output({ verdict: 'FAIL PRODUCT', attempts: [attempt(1, 'not-expected')] }), 'class: FAIL PRODUCT needs class PRODUCT'],
    ['FAIL SCRIPT with class PRODUCT', output({ verdict: 'FAIL SCRIPT', class: 'PRODUCT', attempts: [attempt(1, 'not-expected')] }), 'class: FAIL SCRIPT needs class SCRIPT or ENV'],
    ['unknown class', output({ class: 'UI' }), 'class: must be PRODUCT, SCRIPT, ENV or null'],
    ['PASS with too few attempts', output({ attempts: [attempt(1)] }), 'attempts: PASS needs 3 attempts (one per allowed attempt, none reproduced)'],
    ['too many attempts', output({ verdict: 'INCONCLUSIVE (mixed)', attempts: [attempt(1), attempt(2), attempt(3), attempt(4)] }), 'attempts: at most 3'],
    ['PASS with a not-expected attempt', output({ attempts: [attempt(1), attempt(2, 'not-expected'), attempt(3)] }), 'attempts: PASS needs every attempt expected'],
    ['FAIL with every attempt expected', output({ verdict: 'FAIL PRODUCT', class: 'PRODUCT' }), 'attempts: a FAIL needs a not-expected attempt'],
    ['attempts out of order', output({ attempts: [attempt(2), attempt(1), attempt(3)] }), 'attempts[0].n: must be 1'],
    ['bad outcome', output({ attempts: [{ ...attempt(1), outcome: 'ok' }, attempt(2), attempt(3)] }), 'attempts[0].outcome: must be expected, not-expected or blocked'],
    ['empty observation', output({ attempts: [{ ...attempt(1), observation: '' }, attempt(2), attempt(3)] }), 'attempts[0].observation: must be non-empty words'],
    ['missing screenshot on an expected attempt', output({ attempts: [{ ...attempt(1), screenshot: null }, attempt(2), attempt(3)] }), 'attempts[0].screenshot: required at the Expect step'],
    ['screenshot outside the hand folder', output({ attempts: [{ ...attempt(1), screenshot: `${RUN_DIR}/hand/${SLUG}/../../cases/x.png` }, attempt(2), attempt(3)] }), `attempts[0].screenshot: must be a file in hand/${SLUG}/`],
    ['screenshot file missing', output(), 'attempts[2].screenshot: attempt-3.png does not exist'],
    ['actionsPerformed not a list', output({ actionsPerformed: 'none' }), 'actionsPerformed: must be an array'],
    ['action without text', output({ actionsPerformed: [{ step: 1, action: '', target: 'x' }] }), 'actionsPerformed[0].action: must be non-empty words'],
    ['bad when', output({ when: 'today' }), 'when: must be YYYY-MM-DD'],
    ['jira missing', (({ jira, ...rest }) => rest)(output()), 'jira: must be present: a Jira key or null'],
    ['jira not a key', output({ jira: 'see ticket' }), 'jira: must be a Jira key or null'],
    ['notes not text', output({ notes: 3 }), 'notes: must be a string'],
  ])('%s', (_, out, error) => {
    const files = error.includes('attempt-3.png does not exist') ? ['attempt-1.png', 'attempt-2.png'] : FILES
    expect(firstError(out, files)).toBe(error)
  })
})
