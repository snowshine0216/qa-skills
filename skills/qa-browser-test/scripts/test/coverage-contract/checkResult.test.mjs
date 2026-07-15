import { describe, it, expect } from 'vitest'
import { appendCheckEvent } from '../../lib/coverage-contract/checkJournal.mjs'
import { deriveCheckResults, extendResultWithChecks, canCarryForwardCheck } from '../../lib/coverage-contract/checkResult.mjs'

const EVIDENCE = { screenshots: ['scenarios/scenario-01--Library-Report--authoring/screenshots/001.png'], console: [], network: [] }

const MANIFEST = {
  coverage_contract_version: 2,
  env_build_identity: { env: 'test-env', build: '11.6.0700' },
  checks: [
    {
      check_id: 'check-date', source_scenario_id: 'scenario-01', unit_id: 'scenario-01--Library-Report--authoring',
      dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report',
      coverage_depth: 'master', status_kind: 'required',
    },
    {
      check_id: 'check-string', source_scenario_id: 'scenario-01', unit_id: 'scenario-01--Library-Report--authoring',
      dimension: 'metric-data-type', value: 'String', fixture_name: 'QA-MetricType-Report',
      coverage_depth: 'master', status_kind: 'required',
    },
    {
      check_id: 'check-char-secondary', source_scenario_id: 'scenario-01', unit_id: 'scenario-01--Library-Report--consumption',
      dimension: 'metric-data-type', value: 'Char', fixture_name: 'QA-MetricType-Report',
      coverage_depth: 'secondary', status_kind: 'conditional',
    },
  ],
}

const UNIT_CHECKS = MANIFEST.checks.filter((c) => c.unit_id === 'scenario-01--Library-Report--authoring')

describe('deriveCheckResults', () => {
  it('yields one entry per manifest check', () => {
    const results = deriveCheckResults([], MANIFEST)
    expect(results).toHaveLength(3)
    expect(results.map((r) => r.check_id)).toEqual(['check-date', 'check-string', 'check-char-secondary'])
  })

  it('reports the terminal status + evidence pointer for a journaled check', () => {
    let journal = appendCheckEvent([], { check_id: 'check-date', status: 'pending', attempt: 1, generation: 1 })
    journal = appendCheckEvent(journal, { check_id: 'check-date', status: 'pass', attempt: 1, generation: 1, evidence: EVIDENCE })
    const results = deriveCheckResults(journal, MANIFEST)
    const dateResult = results.find((r) => r.check_id === 'check-date')
    expect(dateResult.status).toBe('pass')
    expect(dateResult.evidence).not.toBe(null)
    expect(dateResult.evidence.screenshots[0]).toContain('001.png')
    expect(dateResult.attempt).toBe(1)
    expect(dateResult.generation).toBe(1)
  })

  it('carries fixture/contract/env-build fingerprints + coverage_depth on every entry', () => {
    const results = deriveCheckResults([], MANIFEST)
    const dateResult = results.find((r) => r.check_id === 'check-date')
    expect(dateResult.fixture_name).toBe('QA-MetricType-Report')
    expect(dateResult.contract_version).toBe(2)
    expect(dateResult.env_build_identity).toEqual({ env: 'test-env', build: '11.6.0700' })
    expect(dateResult.coverage_depth).toBe('master')
  })

  it('an un-journaled REQUIRED check defaults to pending, never pass', () => {
    const results = deriveCheckResults([], MANIFEST)
    const dateResult = results.find((r) => r.check_id === 'check-date')
    expect(dateResult.status).toBe('pending')
  })

  it('an un-journaled CONDITIONAL check defaults to conditional, never pending/skipped', () => {
    const results = deriveCheckResults([], MANIFEST)
    const charResult = results.find((r) => r.check_id === 'check-char-secondary')
    expect(charResult.status).toBe('conditional')
  })
})

describe('extendResultWithChecks — result.json v1/v2 coexistence', () => {
  it('adds check_results + coverage_depth while preserving v1 steps_total/steps_pass unchanged', () => {
    const v1Result = {
      scenario_id: 'scenario-01--Library-Report--authoring',
      status: 'pass',
      steps_total: 4,
      steps_pass: 4,
      started_at: '2026-07-15T00:00:00Z',
      completed_at: '2026-07-15T00:01:00Z',
    }
    let journal = appendCheckEvent([], { check_id: 'check-date', status: 'pass', attempt: 1, generation: 1, evidence: EVIDENCE })
    const unit = { id: 'scenario-01--Library-Report--authoring', coverage_depth: 'master' }
    const extended = extendResultWithChecks(v1Result, journal, { ...MANIFEST, checks: UNIT_CHECKS }, unit)

    // v1 fields byte-identical
    expect(extended.scenario_id).toBe(v1Result.scenario_id)
    expect(extended.status).toBe(v1Result.status)
    expect(extended.steps_total).toBe(4)
    expect(extended.steps_pass).toBe(4)
    expect(extended.started_at).toBe(v1Result.started_at)
    expect(extended.completed_at).toBe(v1Result.completed_at)

    // v2 additions
    expect(extended.check_results).toHaveLength(2)
    expect(extended.coverage_depth).toBe('master')
  })

  it('does not mutate the v1 result object or the journal passed in', () => {
    const v1Result = { scenario_id: 's', status: 'pass', steps_total: 1, steps_pass: 1 }
    const journal = appendCheckEvent([], { check_id: 'check-date', status: 'pass', attempt: 1, generation: 1, evidence: EVIDENCE })
    const journalSnapshot = JSON.parse(JSON.stringify(journal))
    const v1Snapshot = JSON.parse(JSON.stringify(v1Result))
    extendResultWithChecks(v1Result, journal, { ...MANIFEST, checks: UNIT_CHECKS }, { id: 'u', coverage_depth: 'master' })
    expect(v1Result).toEqual(v1Snapshot)
    expect(journal).toEqual(journalSnapshot)
  })
})

describe('canCarryForwardCheck', () => {
  const prevPass = {
    check_id: 'check-date', status: 'pass', fixture_name: 'QA-MetricType-Report',
    env_build_identity: { env: 'test-env', build: '11.6.0700' }, contract_version: 2,
  }

  it('true when check/fixture/env-build/contract fingerprints all match', () => {
    const cur = { check_id: 'check-date', fixture_name: 'QA-MetricType-Report', env_build_identity: { env: 'test-env', build: '11.6.0700' }, contract_version: 2 }
    expect(canCarryForwardCheck(prevPass, cur)).toBe(true)
  })

  it('false when the fixture fingerprint differs', () => {
    const cur = { check_id: 'check-date', fixture_name: 'SomeOtherFixture', env_build_identity: prevPass.env_build_identity, contract_version: 2 }
    expect(canCarryForwardCheck(prevPass, cur)).toBe(false)
  })

  it('false when the env/build fingerprint differs', () => {
    const cur = { check_id: 'check-date', fixture_name: 'QA-MetricType-Report', env_build_identity: { env: 'different-env', build: '11.6.0700' }, contract_version: 2 }
    expect(canCarryForwardCheck(prevPass, cur)).toBe(false)
  })

  it('false when the contract version differs', () => {
    const cur = { check_id: 'check-date', fixture_name: 'QA-MetricType-Report', env_build_identity: prevPass.env_build_identity, contract_version: 1 }
    expect(canCarryForwardCheck(prevPass, cur)).toBe(false)
  })

  it('false when the check_id differs', () => {
    const cur = { check_id: 'check-other', fixture_name: 'QA-MetricType-Report', env_build_identity: prevPass.env_build_identity, contract_version: 2 }
    expect(canCarryForwardCheck(prevPass, cur)).toBe(false)
  })

  it('false when prev or cur is missing', () => {
    expect(canCarryForwardCheck(null, { check_id: 'x' })).toBe(false)
    expect(canCarryForwardCheck(prevPass, null)).toBe(false)
  })
})
