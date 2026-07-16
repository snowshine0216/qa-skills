// Task 8 — strict status-precedence aggregation over a coverage-contract manifest's
// checks[] and their corresponding check_results[] (checkResult.mjs's
// deriveCheckResults). ADR 0024 decision 11 / plan D8/D11.
//
// Precedence (most severe wins): fail > blocked > partial > pass_with_parity > pass.
import { describe, it, expect } from 'vitest'
import { aggregateStatus } from '../../lib/coverage-contract/statusAggregate.mjs'
import { buildManifest } from '../../lib/coverage-contract/manifestBuilder.mjs'
import { deriveCheckResults } from '../../lib/coverage-contract/checkResult.mjs'
import { appendCheckEvent } from '../../lib/coverage-contract/checkJournal.mjs'

// ── Fixture builders ─────────────────────────────────────────────────────────

function masterCheck(id, overrides = {}) {
  return {
    check_id: id,
    source_scenario_id: 'scenario-01',
    unit_id: 'scenario-01--Library-Report--authoring',
    dimension: 'metric-data-type',
    value: 'Date',
    fixture_name: 'QA-Fixture',
    coverage_depth: 'master',
    status_kind: 'required',
    ...overrides,
  }
}

function canaryCheck(id, overrides = {}) {
  return {
    check_id: id,
    source_scenario_id: 'scenario-01',
    unit_id: 'scenario-01--Library-Report--consumption',
    dimension: 'metric-data-type',
    value: 'Date',
    fixture_name: 'QA-Fixture',
    coverage_depth: 'secondary',
    status_kind: 'canary',
    ...overrides,
  }
}

function conditionalCheck(id, overrides = {}) {
  return {
    check_id: id,
    source_scenario_id: 'scenario-01',
    unit_id: 'scenario-01--Library-Report--consumption',
    dimension: 'metric-data-type',
    value: 'String',
    fixture_name: 'QA-Fixture',
    coverage_depth: 'secondary',
    status_kind: 'conditional',
    ...overrides,
  }
}

function browserUnit(id, coverageDepth) {
  return { id, source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: coverageDepth === 'master' ? 'authoring' : 'consumption', kind: 'browser', coverage_depth: coverageDepth }
}

function unsupportedUnit(id = 'scenario-01--Workstation-Report--authoring') {
  return { id, source_scenario_id: 'scenario-01', surface: 'Workstation-Report', mode: 'authoring', kind: 'unsupported', coverage_depth: null }
}

function result(checkId, status, overrides = {}) {
  return { check_id: checkId, status, dimension: 'metric-data-type', value: 'Date', coverage_depth: 'master', status_kind: 'required', evidence: null, ...overrides }
}

// Exhaustive master(pass) + canary(pass) manifest — the shared baseline every
// "adjacent status" test below perturbs by exactly one field, so the diff between
// tests IS the precedence proof.
function exhaustiveParityManifest() {
  return {
    source_scenarios: [{ id: 'scenario-01', title: 't', priority: 'P1' }],
    execution_units: [browserUnit('scenario-01--Library-Report--authoring', 'master'), browserUnit('scenario-01--Library-Report--consumption', 'secondary')],
    checks: [masterCheck('m1'), canaryCheck('c1')],
  }
}

function exhaustiveParityResults() {
  return [result('m1', 'pass'), result('c1', 'pass', { coverage_depth: 'secondary', status_kind: 'canary', value: 'Date' })]
}

// ── Step 1: the four brief-mandated scenarios ────────────────────────────────

describe('aggregateStatus — precedence scenarios (brief step 1)', () => {
  it('exhaustive master + all required canaries pass → pass_with_parity', () => {
    const out = aggregateStatus(exhaustiveParityManifest(), exhaustiveParityResults())
    expect(out.status).toBe('pass_with_parity')
    expect(out.review_waived).toBe(false)
  })

  it('a required unsupported unit present → partial', () => {
    const manifest = { ...exhaustiveParityManifest(), execution_units: [...exhaustiveParityManifest().execution_units, unsupportedUnit()] }
    const out = aggregateStatus(manifest, exhaustiveParityResults())
    expect(out.status).toBe('partial')
  })

  it('any check fail → fail (precedence beats parity) — same fixture as the pass_with_parity case, one check flipped', () => {
    const results = [result('m1', 'pass'), result('c1', 'fail', { coverage_depth: 'secondary', status_kind: 'canary', value: 'Date' })]
    const out = aggregateStatus(exhaustiveParityManifest(), results)
    expect(out.status).toBe('fail')
  })

  it('a review waiver sets review_waived: true WITHOUT changing the base status', () => {
    const waiver = { operator: 'harry', timestamp: '2026-07-15T00:00:00Z', findings: [{ criterion_id: 'x', score: 5, finding: 'note' }], manifest_hash: 'abc', review_hash: 'def' }
    const out = aggregateStatus(exhaustiveParityManifest(), exhaustiveParityResults(), waiver)
    expect(out.status).toBe('pass_with_parity')
    expect(out.review_waived).toBe(true)
  })

  it('a review waiver applied to an otherwise-failing run stays fail — waiver never launders a real failure', () => {
    const results = [result('m1', 'fail'), result('c1', 'pass', { coverage_depth: 'secondary', status_kind: 'canary', value: 'Date' })]
    const waiver = { operator: 'harry', timestamp: '2026-07-15T00:00:00Z', findings: [], manifest_hash: 'abc', review_hash: 'def' }
    const out = aggregateStatus(exhaustiveParityManifest(), results, waiver)
    expect(out.status).toBe('fail')
    expect(out.review_waived).toBe(true)
  })
})

// ── Adjacent-status precedence proof — one field flipped at a time ──────────

describe('aggregateStatus — adjacent-status precedence (self-review requirement)', () => {
  it('blocked beats partial/pass_with_parity: one check blocked among otherwise-exhaustive checks', () => {
    const results = [result('m1', 'pass'), result('c1', 'blocked', { coverage_depth: 'secondary', status_kind: 'canary', value: 'Date' })]
    const out = aggregateStatus(exhaustiveParityManifest(), results)
    expect(out.status).toBe('blocked')
  })

  it('fail beats blocked: both a fail and a blocked check present → fail wins', () => {
    const manifest = {
      ...exhaustiveParityManifest(),
      checks: [...exhaustiveParityManifest().checks, masterCheck('m2', { value: 'String' })],
    }
    const results = [result('m1', 'blocked'), result('c1', 'pass', { coverage_depth: 'secondary', status_kind: 'canary', value: 'Date' }), result('m2', 'fail', { value: 'String' })]
    const out = aggregateStatus(manifest, results)
    expect(out.status).toBe('fail')
  })

  it('partial beats pass_with_parity: canary still pending while master is exhaustive', () => {
    const results = [result('m1', 'pass'), result('c1', 'pending', { coverage_depth: 'secondary', status_kind: 'canary', value: 'Date' })]
    const out = aggregateStatus(exhaustiveParityManifest(), results)
    expect(out.status).toBe('partial')
  })

  it('an invalidated check (fingerprint mismatch, needs replay) is not exhaustive → partial, not pass_with_parity, not fail', () => {
    const results = [result('m1', 'pass'), result('c1', 'invalidated', { coverage_depth: 'secondary', status_kind: 'canary', value: 'Date' })]
    const out = aggregateStatus(exhaustiveParityManifest(), results)
    expect(out.status).toBe('partial')
  })

  it('a flaky check is treated as a failure, not silently passed', () => {
    const results = [result('m1', 'pass'), result('c1', 'flaky', { coverage_depth: 'secondary', status_kind: 'canary', value: 'Date' })]
    const out = aggregateStatus(exhaustiveParityManifest(), results)
    expect(out.status).toBe('fail')
  })

  it('an explicit scope filter (checkResults omits a manifest-declared check) → partial, not a crash or silent pass', () => {
    const results = [result('m1', 'pass')] // c1 entirely missing — caller filtered it out
    const out = aggregateStatus(exhaustiveParityManifest(), results)
    expect(out.status).toBe('partial')
  })

  it('conditional-but-inactive checks do NOT count against pass_with_parity', () => {
    const manifest = { ...exhaustiveParityManifest(), checks: [...exhaustiveParityManifest().checks, conditionalCheck('cond1')] }
    const results = [...exhaustiveParityResults(), result('cond1', 'conditional', { coverage_depth: 'secondary', status_kind: 'conditional', value: 'String' })]
    const out = aggregateStatus(manifest, results)
    expect(out.status).toBe('pass_with_parity')
  })

  it('an ACTIVATED conditional check that has not yet reached pass demotes to partial (not fail, not silently ignored)', () => {
    const manifest = { ...exhaustiveParityManifest(), checks: [...exhaustiveParityManifest().checks, conditionalCheck('cond1')] }
    const results = [...exhaustiveParityResults(), result('cond1', 'in_progress', { coverage_depth: 'secondary', status_kind: 'conditional', value: 'String' })]
    const out = aggregateStatus(manifest, results)
    expect(out.status).toBe('partial')
  })

  it('an activated conditional check that DOES pass is fine — still pass_with_parity', () => {
    const manifest = { ...exhaustiveParityManifest(), checks: [...exhaustiveParityManifest().checks, conditionalCheck('cond1')] }
    const results = [...exhaustiveParityResults(), result('cond1', 'pass', { coverage_depth: 'secondary', status_kind: 'conditional', value: 'String' })]
    const out = aggregateStatus(manifest, results)
    expect(out.status).toBe('pass_with_parity')
  })

  it('plain pass is reachable when the manifest declares NO secondary/canary coverage at all', () => {
    const manifest = {
      source_scenarios: [{ id: 'scenario-01', title: 't', priority: 'P1' }],
      execution_units: [browserUnit('scenario-01--Library-Report--authoring', 'master')],
      checks: [masterCheck('m1')],
    }
    const out = aggregateStatus(manifest, [result('m1', 'pass')])
    expect(out.status).toBe('pass')
  })

  it('pass_with_parity beats pass: even 100% exhaustive coverage (master+canary+activated-conditional all pass) still reports the qualified label when the manifest declares secondary coverage', () => {
    const manifest = { ...exhaustiveParityManifest(), checks: [...exhaustiveParityManifest().checks, conditionalCheck('cond1')] }
    const results = [...exhaustiveParityResults(), result('cond1', 'pass', { coverage_depth: 'secondary', status_kind: 'conditional', value: 'String' })]
    const out = aggregateStatus(manifest, results)
    expect(out.status).toBe('pass_with_parity')
  })
})

// ── counts ─────────────────────────────────────────────────────────────────

describe('aggregateStatus — counts', () => {
  it('reports source_scenarios/browser_units/unsupported_units/master_checks/parity_canaries denominators', () => {
    const manifest = { ...exhaustiveParityManifest(), execution_units: [...exhaustiveParityManifest().execution_units, unsupportedUnit()] }
    const out = aggregateStatus(manifest, exhaustiveParityResults())
    expect(out.counts.source_scenarios).toBe(1)
    expect(out.counts.browser_units).toBe(2)
    expect(out.counts.unsupported_units).toBe(1)
    expect(out.counts.master_checks).toBe(1)
    expect(out.counts.master_pass).toBe(1)
    expect(out.counts.parity_canaries).toBe(1)
    expect(out.counts.parity_canaries_pass).toBe(1)
  })

  it('conditional_activated counts only checks that left the dormant "conditional" state', () => {
    const manifest = { ...exhaustiveParityManifest(), checks: [...exhaustiveParityManifest().checks, conditionalCheck('cond1'), conditionalCheck('cond2', { value: 'Char' })] }
    const results = [
      ...exhaustiveParityResults(),
      result('cond1', 'pass', { coverage_depth: 'secondary', status_kind: 'conditional', value: 'String' }),
      result('cond2', 'conditional', { coverage_depth: 'secondary', status_kind: 'conditional', value: 'Char' }),
    ]
    const out = aggregateStatus(manifest, results)
    expect(out.counts.conditional_total).toBe(2)
    expect(out.counts.conditional_activated).toBe(1)
    expect(out.counts.conditional_activated_pass).toBe(1)
  })

  it('fail/blocked/pass counts reflect checkResults statuses', () => {
    const manifest = { ...exhaustiveParityManifest(), checks: [...exhaustiveParityManifest().checks, masterCheck('m2', { value: 'String' })] }
    const results = [result('m1', 'pass'), result('c1', 'fail', { coverage_depth: 'secondary', status_kind: 'canary', value: 'Date' }), result('m2', 'blocked', { value: 'String' })]
    const out = aggregateStatus(manifest, results)
    expect(out.counts.pass).toBe(1)
    expect(out.counts.fail).toBe(1)
    expect(out.counts.blocked).toBe(1)
  })
})

// ── Integration — real buildManifest + deriveCheckResults, not hand-rolled ──

describe('aggregateStatus — integration with the real Task 3/6 pipeline', () => {
  const PARSED_PLAN = {
    scenarios: [{
      id: 'scenario-01',
      title: 'Metric data type formatting',
      priority: 'P1',
      matrix: [{ surface: 'Library-Report', mode: 'authoring' }, { surface: 'Library-Report', mode: 'consumption' }],
      iterates: [{ dimension: 'metric-data-type', values: ['Date', 'String'] }],
    }],
  }
  const OBJECTS_TO_CREATE = {
    standalone_files: [],
    strategy_objects: [{ name: 'QA-MetricType-Report', covers_iterates: [{ dimension: 'metric-data-type', values: ['Date', 'String'] }] }],
    iteration_fixture_bindings: [
      { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report' },
      { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'String', fixture_name: 'QA-MetricType-Report' },
    ],
  }

  function realManifest() {
    return buildManifest({ parsedPlan: PARSED_PLAN, objectsToCreate: OBJECTS_TO_CREATE, envBuildIdentity: { env: 'e', build: 'b' }, contractVersion: 2 })
  }

  it('all master checks pass + the secondary canary passes → pass_with_parity end-to-end', () => {
    const manifest = realManifest()
    let journal = []
    for (const check of manifest.checks) {
      journal = appendCheckEvent(journal, { check_id: check.check_id, status: 'pass', kind: 'value', attempt: 1, generation: 1, evidence: 'observed ok' })
    }
    const checkResults = deriveCheckResults(journal, manifest)
    const out = aggregateStatus(manifest, checkResults)
    expect(out.status).toBe('pass_with_parity')
  })

  it('a master check fails end-to-end → fail, even though the canary would have passed', () => {
    const manifest = realManifest()
    let journal = []
    for (const check of manifest.checks) {
      const status = check.coverage_depth === 'master' && check.value === 'String' ? 'fail' : 'pass'
      journal = appendCheckEvent(journal, { check_id: check.check_id, status, kind: 'value', attempt: 1, generation: 1, evidence: 'observed' })
    }
    const checkResults = deriveCheckResults(journal, manifest)
    const out = aggregateStatus(manifest, checkResults)
    expect(out.status).toBe('fail')
  })

  it('an un-journaled run (nothing executed yet) is partial, never a false pass', () => {
    const manifest = realManifest()
    const checkResults = deriveCheckResults([], manifest)
    const out = aggregateStatus(manifest, checkResults)
    expect(out.status).toBe('partial')
  })
})
