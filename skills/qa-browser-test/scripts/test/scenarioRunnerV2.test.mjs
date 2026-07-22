// Task 6 — fingerprint-gated resume + order-dependent unit replay (coverage-contract v2).
// Pure planning only: scenarioRunner.mjs stays I/O-free (the caller/atomicUnitCommit.mjs
// owns reading/writing the journal and result.json).
import { describe, it, expect } from 'vitest'
import {
  planCheckResume,
  firstIncompleteCheck,
  buildCheckEventsForAttempt,
} from '../lib/scenario-execution/scenarioRunner.mjs'

const MANIFEST = {
  coverage_contract_version: 2,
  env_build_identity: { env: 'test-env', build: '11.6.0700' },
}

const UNIT = { id: 'scenario-01--Library-Report--authoring', coverage_depth: 'master' }

const CHECKS = [
  { check_id: 'check-date', unit_id: UNIT.id, dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report', coverage_depth: 'master', status_kind: 'required' },
  { check_id: 'check-string', unit_id: UNIT.id, dimension: 'metric-data-type', value: 'String', fixture_name: 'QA-MetricType-Report', coverage_depth: 'master', status_kind: 'required' },
  { check_id: 'check-char', unit_id: UNIT.id, dimension: 'metric-data-type', value: 'Char', fixture_name: 'QA-MetricType-Report', coverage_depth: 'master', status_kind: 'required' },
]

function priorResult(checkId, overrides = {}) {
  return {
    check_id: checkId,
    status: 'pass',
    fixture_name: 'QA-MetricType-Report',
    env_build_identity: { env: 'test-env', build: '11.6.0700' },
    contract_version: 2,
    ...overrides,
  }
}

describe('planCheckResume — redispatch resumes at the first incomplete check', () => {
  it('a fully-fresh unit (no prior results) dispatches every check', () => {
    const plan = planCheckResume({ unit: UNIT, checks: CHECKS, priorCheckResults: [], manifest: MANIFEST })
    expect(plan.every((p) => p.action === 'dispatch')).toBe(true)
    expect(firstIncompleteCheck(plan).check_id).toBe('check-date')
  })

  it('resumes at the first check with no prior pass, skipping ones already dispatched-and-passed', () => {
    const priorCheckResults = [priorResult('check-date')]
    const plan = planCheckResume({ unit: UNIT, checks: CHECKS, priorCheckResults, manifest: MANIFEST })
    expect(plan.find((p) => p.check_id === 'check-date').action).toBe('carry_forward')
    expect(firstIncompleteCheck(plan).check_id).toBe('check-string')
  })
})

describe('planCheckResume — fingerprint-gated carry-forward', () => {
  it('a passed check carries forward when fixture/env-build/contract fingerprints all match', () => {
    const priorCheckResults = [priorResult('check-date')]
    const plan = planCheckResume({ unit: UNIT, checks: CHECKS, priorCheckResults, manifest: MANIFEST })
    const entry = plan.find((p) => p.check_id === 'check-date')
    expect(entry.action).toBe('carry_forward')
    expect(entry.invalidate).toBe(false)
  })

  it('a non-pass prior result (fail/blocked/pending) is never carried forward — always re-dispatched', () => {
    const priorCheckResults = [priorResult('check-date', { status: 'fail' })]
    const plan = planCheckResume({ unit: UNIT, checks: CHECKS, priorCheckResults, manifest: MANIFEST })
    const entry = plan.find((p) => p.check_id === 'check-date')
    expect(entry.action).toBe('dispatch')
  })

  it('a fixture fingerprint change invalidates a prior pass and forces re-dispatch', () => {
    const priorCheckResults = [priorResult('check-date', { fixture_name: 'SomeOtherFixture' })]
    const plan = planCheckResume({ unit: UNIT, checks: CHECKS, priorCheckResults, manifest: MANIFEST })
    const entry = plan.find((p) => p.check_id === 'check-date')
    expect(entry.action).toBe('dispatch')
    expect(entry.invalidate).toBe(true)
  })

  it('an env/build fingerprint change (fresh build) invalidates a prior pass', () => {
    const priorCheckResults = [priorResult('check-date', { env_build_identity: { env: 'test-env', build: '11.6.0800' } })]
    const plan = planCheckResume({ unit: UNIT, checks: CHECKS, priorCheckResults, manifest: MANIFEST })
    expect(plan.find((p) => p.check_id === 'check-date').invalidate).toBe(true)
  })

  it('a contract-version change invalidates a prior pass', () => {
    const priorCheckResults = [priorResult('check-date', { contract_version: 1 })]
    const plan = planCheckResume({ unit: UNIT, checks: CHECKS, priorCheckResults, manifest: MANIFEST })
    expect(plan.find((p) => p.check_id === 'check-date').invalidate).toBe(true)
  })
})

describe('planCheckResume — order-dependent unit replay (resume_scope: unit)', () => {
  it('replays every check, ignoring otherwise-carryable passed fingerprints', () => {
    const orderedUnit = { ...UNIT, resume_scope: 'unit' }
    const priorCheckResults = [priorResult('check-date'), priorResult('check-string')]
    const plan = planCheckResume({ unit: orderedUnit, checks: CHECKS, priorCheckResults, manifest: MANIFEST })
    expect(plan.every((p) => p.action === 'dispatch')).toBe(true)
    expect(firstIncompleteCheck(plan).check_id).toBe('check-date')
  })

  it('an order-independent unit with the same prior results does NOT replay the passed ones', () => {
    const priorCheckResults = [priorResult('check-date'), priorResult('check-string')]
    const plan = planCheckResume({ unit: UNIT, checks: CHECKS, priorCheckResults, manifest: MANIFEST })
    expect(plan.filter((p) => p.action === 'carry_forward')).toHaveLength(2)
  })
})

describe('buildCheckEventsForAttempt — pure transform to journal-append-ready events', () => {
  it('maps executor-reported outcomes to appendCheckEvent-shaped events for this attempt', () => {
    const events = buildCheckEventsForAttempt({
      outcomes: [
        { check_id: 'check-date', status: 'pass', evidence: { screenshots: ['a.png'] } },
        { check_id: 'unit-setup', status: 'fail', kind: 'setup', evidence: { console: ['boom'] } },
      ],
      attempt: 2,
      generation: 1,
    })
    expect(events).toEqual([
      { check_id: 'check-date', status: 'pass', kind: 'value', attempt: 2, generation: 1, evidence: { screenshots: ['a.png'] } },
      { check_id: 'unit-setup', status: 'fail', kind: 'setup', attempt: 2, generation: 1, evidence: { console: ['boom'] } },
    ])
  })

  it('returns an empty array for no outcomes', () => {
    expect(buildCheckEventsForAttempt({ outcomes: [], attempt: 1, generation: 1 })).toEqual([])
    expect(buildCheckEventsForAttempt({ attempt: 1, generation: 1 })).toEqual([])
  })
})
