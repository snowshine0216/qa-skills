// The scheduler-run fix chain (SPEC-actions "Clarified in F5": the agent writes, the scheduler acts), pure: what each
// qa-wdio-fix-jobs approved-draft verb's result means for the next step and for the case's recorded ending.
import { describe, expect, it } from 'vitest'
import { CHAIN, VERB_TIMEOUT_MS, chainTimeoutMs, endingOfSession, nextStep } from '../../lib/fix/chain.mjs'

describe('the chain', () => {
  it('runs validate → candidate → local-run → publish, each bounded; the local runs take at most 50 min and the chain fits 90 min', () => {
    expect(CHAIN).toEqual(['validate', 'candidate', 'local-run', 'publish'])
    expect(VERB_TIMEOUT_MS['local-run']).toBeLessThanOrEqual(50 * 60 * 1000)
    expect(chainTimeoutMs()).toBeLessThanOrEqual(90 * 60 * 1000)
  })
})

describe('nextStep', () => {
  it.each([
    ['validate', { exitCode: 0, body: { ok: true } }, { next: true }],
    ['validate', { exitCode: 3, body: { ok: false, errors: ['undeclared change x', 'hook missing'] } }, { record: { status: 'failed', reason: 'validate: undeclared change x; hook missing' } }],
    ['candidate', { exitCode: 0, body: { status: 'candidate' } }, { next: true }],
    ['candidate', { exitCode: 3, body: { status: 'proposal-only', reason: 'the safety scan flagged retry_added' } }, { record: { status: 'proposal-only', reason: 'the safety scan flagged retry_added' } }],
    ['candidate', { exitCode: 3, body: { status: 'failed', reason: 'commit failed' } }, { record: { status: 'failed', reason: 'candidate: commit failed' } }],
    ['local-run', { exitCode: 0, body: { status: 'green' } }, { next: true }],
    ['local-run', { exitCode: 3, body: { status: 'red', runs: [{ n: 1, green: true, log: 'work/local-run-1.log' }, { n: 2, green: false, reason: 'WDIO exited 1', log: 'work/local-run-2.log' }] } }, { record: { status: 'failed', reason: 'local headless run 2 red: WDIO exited 1 (logs work/local-run-1.log, work/local-run-2.log)' } }],
    ['local-run', { exitCode: 3, body: { status: 'refused', reason: 'tests/wdio/node_modules differs' } }, { record: { status: 'failed', reason: 'local-run: tests/wdio/node_modules differs' } }],
    ['publish', { exitCode: 0, body: { status: 'draft-pr', pr: 'https://github.com/o/web-dossier/pull/5', ciBuild: 'https://ci/job/J/9/' } }, { pr: 'https://github.com/o/web-dossier/pull/5', ciBuild: 'https://ci/job/J/9/' }],
    ['publish', { exitCode: 3, body: { status: 'proposal-only', reason: 'flag' } }, { record: { status: 'proposal-only', reason: 'flag' } }],
    ['publish', { exitCode: 3, body: { status: 'refused', reason: 'not approved' } }, { record: { status: 'failed', reason: 'publish: not approved' } }],
    ['publish', { exitCode: null, body: null, timedOut: true }, { record: { status: 'failed', reason: 'publish: timed out' } }],
    ['candidate', { exitCode: 1, body: null, stderr: 'Usage: x' }, { record: { status: 'failed', reason: 'candidate: exit 1 (Usage: x)' } }],
  ])('%s %j → %j', (verb, result, step) => {
    expect(nextStep(verb, result)).toEqual(step)
  })
})

describe('endingOfSession', () => {
  it('a session that did not end normally is recorded failed without running the chain', () => {
    expect(endingOfSession('0')).toBeNull()
    expect(endingOfSession('3')).toEqual({ status: 'failed', reason: 'session ended without a result (exit 3)' })
    expect(endingOfSession('timeout')).toEqual({ status: 'failed', reason: 'session ended without a result (timeout)' })
  })
})
