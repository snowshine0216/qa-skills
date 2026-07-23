import { describe, it, expect } from 'vitest'
import { appendCheckEvent } from '../../lib/coverage-contract/checkJournal.mjs'
import { deriveCheckResults, extendResultWithChecks, canCarryForwardCheck, pendingRequiredCheckIds } from '../../lib/coverage-contract/checkResult.mjs'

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

// P1 #374 4.1 — a unit that commits with required checks still `pending` must name
// WHICH check ids are missing, otherwise the operator has nothing to act on. This is the
// pure selection core behind that diagnostic; it never decides status or exit semantics.
describe('pendingRequiredCheckIds', () => {
  it('names the required checks whose final status is still pending', () => {
    const journal = appendCheckEvent([], { check_id: 'check-date', status: 'pass', attempt: 1, generation: 1, evidence: EVIDENCE })
    const results = deriveCheckResults(journal, { ...MANIFEST, checks: UNIT_CHECKS })
    expect(pendingRequiredCheckIds(results)).toEqual(['check-string'])
  })

  it('returns the ids SORTED, independent of manifest/journal ordering', () => {
    const results = [
      { check_id: 'check-zulu', status: 'pending', status_kind: 'required' },
      { check_id: 'check-alpha', status: 'pending', status_kind: 'required' },
      { check_id: 'check-mike', status: 'pending', status_kind: 'required' },
    ]
    expect(pendingRequiredCheckIds(results)).toEqual(['check-alpha', 'check-mike', 'check-zulu'])
  })

  it('excludes conditional checks even when they are still pending', () => {
    const results = [
      { check_id: 'check-cond', status: 'pending', status_kind: 'conditional' },
      { check_id: 'check-req', status: 'pending', status_kind: 'required' },
    ]
    expect(pendingRequiredCheckIds(results)).toEqual(['check-req'])
  })

  it('excludes every non-pending final status (pass, fail, skipped, blocked, conditional)', () => {
    const results = [
      { check_id: 'c-pass', status: 'pass', status_kind: 'required' },
      { check_id: 'c-fail', status: 'fail', status_kind: 'required' },
      { check_id: 'c-skipped', status: 'skipped', status_kind: 'required' },
      { check_id: 'c-blocked', status: 'blocked', status_kind: 'required' },
      { check_id: 'c-conditional', status: 'conditional', status_kind: 'required' },
    ]
    expect(pendingRequiredCheckIds(results)).toEqual([])
  })

  it('returns an empty array for a COMPLETE required journal', () => {
    let journal = appendCheckEvent([], { check_id: 'check-date', status: 'pass', attempt: 1, generation: 1, evidence: EVIDENCE })
    journal = appendCheckEvent(journal, { check_id: 'check-string', status: 'fail', attempt: 1, generation: 1, evidence: EVIDENCE })
    const results = deriveCheckResults(journal, { ...MANIFEST, checks: UNIT_CHECKS })
    expect(pendingRequiredCheckIds(results)).toEqual([])
  })

  it('returns an empty array for empty / missing input rather than throwing', () => {
    expect(pendingRequiredCheckIds([])).toEqual([])
    expect(pendingRequiredCheckIds(null)).toEqual([])
    expect(pendingRequiredCheckIds(undefined)).toEqual([])
  })

  it('treats an unknown/absent status_kind as required (fail closed — never hide a pending check)', () => {
    const results = [
      { check_id: 'check-canary', status: 'pending', status_kind: 'canary' },
      { check_id: 'check-unknown', status: 'pending' },
    ]
    expect(pendingRequiredCheckIds(results)).toEqual(['check-canary', 'check-unknown'])
  })

  it('does not mutate the input array or its entries', () => {
    const results = [
      { check_id: 'check-zulu', status: 'pending', status_kind: 'required' },
      { check_id: 'check-alpha', status: 'pending', status_kind: 'required' },
    ]
    const snapshot = JSON.parse(JSON.stringify(results))
    pendingRequiredCheckIds(results)
    expect(results).toEqual(snapshot)
    expect(results[0].check_id).toBe('check-zulu') // original order intact
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Task 8 (fix A3 part 3) — toCheckResult/deriveCheckResults carry check_kind,
// action, expected for an ACCEPTANCE check; dimension/value stay (and are the
// only oracle fields) for an ITERATION check. Journal/mark-check wire format is
// untouched — this is purely about what deriveCheckResults projects INTO
// result.json's check_results[], never how a check is journaled.
// ─────────────────────────────────────────────────────────────────────────────
describe('deriveCheckResults — acceptance checks (Task 8)', () => {
  const ACCEPTANCE_MANIFEST = {
    coverage_contract_version: 2,
    env_build_identity: { env: 'test-env', build: '11.6.0700' },
    checks: [
      {
        check_id: 'acc-click-run', check_kind: 'acceptance', source_scenario_id: 'scenario-05',
        unit_id: 'scenario-05--Library-Report--authoring', action: 'Click Run',
        expected: 'The dossier renders the filtered grid', fixture_name: 'QA-Prompted-Dossier',
        coverage_depth: 'master', status_kind: 'required',
      },
      {
        check_id: 'iter-date', check_kind: 'iteration', source_scenario_id: 'scenario-01',
        unit_id: 'scenario-01--Library-Report--authoring', dimension: 'metric-data-type', value: 'Date',
        fixture_name: 'QA-MetricType-Report', coverage_depth: 'master', status_kind: 'required',
      },
    ],
  }

  it('carries check_kind, action, expected on an acceptance check_result entry', () => {
    const results = deriveCheckResults([], ACCEPTANCE_MANIFEST)
    const acc = results.find((r) => r.check_id === 'acc-click-run')
    expect(acc.check_kind).toBe('acceptance')
    expect(acc.action).toBe('Click Run')
    expect(acc.expected).toBe('The dossier renders the filtered grid')
  })

  it('an acceptance check_result carries the same fixture/coverage_depth/status_kind fingerprint fields as an iteration one', () => {
    const results = deriveCheckResults([], ACCEPTANCE_MANIFEST)
    const acc = results.find((r) => r.check_id === 'acc-click-run')
    expect(acc.fixture_name).toBe('QA-Prompted-Dossier')
    expect(acc.coverage_depth).toBe('master')
    expect(acc.status_kind).toBe('required')
    expect(acc.status).toBe('pending')
  })

  it('an iteration check_result keeps carrying check_kind, dimension, value — untouched by the acceptance addition', () => {
    const results = deriveCheckResults([], ACCEPTANCE_MANIFEST)
    const iter = results.find((r) => r.check_id === 'iter-date')
    expect(iter.check_kind).toBe('iteration')
    expect(iter.dimension).toBe('metric-data-type')
    expect(iter.value).toBe('Date')
  })

  it('a legacy (schema-1) check with no check_kind field at all reports check_kind: null, never crashes', () => {
    const legacyManifest = {
      coverage_contract_version: 2,
      checks: [{ check_id: 'chk-legacy', unit_id: 'u1', dimension: 'd', value: 'v', fixture_name: null }],
    }
    const results = deriveCheckResults([], legacyManifest)
    expect(results[0].check_kind).toBeNull()
    expect(results[0].dimension).toBe('d')
  })

  it('reports the terminal status for a journaled acceptance check, same as an iteration check', () => {
    let journal = appendCheckEvent([], { check_id: 'acc-click-run', status: 'pending', attempt: 1, generation: 1 })
    journal = appendCheckEvent(journal, { check_id: 'acc-click-run', status: 'fail', attempt: 1, generation: 1, evidence: EVIDENCE })
    const results = deriveCheckResults(journal, ACCEPTANCE_MANIFEST)
    expect(results.find((r) => r.check_id === 'acc-click-run').status).toBe('fail')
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

  // Task 8 (fix A3 part 3): canCarryForwardCheck reads only check_id/fixture_name/
  // env_build_identity/contract_version — never dimension/value/action/expected — so
  // an acceptance-shaped {prev, cur} pair carries forward on the identical fingerprint
  // fields exactly like an iteration one, with no code change required.
  it('true for an acceptance-shaped prev/cur pair when check_id/fixture/env-build/contract fingerprints all match', () => {
    const prevAcceptance = {
      check_id: 'acc-click-run', status: 'pass', fixture_name: 'QA-Prompted-Dossier',
      env_build_identity: { env: 'test-env', build: '11.6.0700' }, contract_version: 2,
    }
    const cur = { check_id: 'acc-click-run', fixture_name: 'QA-Prompted-Dossier', env_build_identity: { env: 'test-env', build: '11.6.0700' }, contract_version: 2 }
    expect(canCarryForwardCheck(prevAcceptance, cur)).toBe(true)
  })
})
