import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { flattenCheckResults, loadCoverageStatus } from '../../lib/run-reporting/finalReportCoverage.mjs'

const UNIT_A = 'scenario-01--Library-Report--authoring'

const V2_MANIFEST = {
  coverage_contract_version: 2,
  source_scenarios: [{ id: 'scenario-01', title: 'Metric formatting', priority: 'P1' }],
  execution_units: [
    { id: UNIT_A, source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
  ],
  checks: [],
  dependencies: [],
}

const V2_PROGRESS_MD = `# Test Progress — FR-COV

<!-- coverage_contract_version: 2 -->

## Scenarios

<!-- unit: ${UNIT_A} -->
### ${UNIT_A} — Metric formatting authoring
**Status:** ⏳ Pending
**Coverage depth:** master
**Fixture:** (none)
**Depends on:** (none)

**Setup:**
1. [x] Open the report
2. [ ] Verify the metric

**Checks:**
(none)
`

const V3_MANIFEST = {
  coverage_contract_version: 3,
  campaigns: [{ id: 'campaign-a' }, { id: 'campaign-b' }],
  execution_units: [
    { unit_id: 'campaign-a:master', campaign_id: 'campaign-a', role: 'master', route: 'browser', check_ids: ['a'], initial_status: 'pending' },
    { unit_id: 'campaign-b:master', campaign_id: 'campaign-b', role: 'master', route: 'browser', check_ids: ['b'], initial_status: 'pending' },
  ],
  checks: [{ check_id: 'a' }, { check_id: 'b' }],
}

async function withRunDir(fn) {
  const runDir = mkdtempSync(join(tmpdir(), 'fr-coverage-'))
  try { return await fn(runDir) } finally { rmSync(runDir, { recursive: true, force: true }) }
}

describe('flattenCheckResults (pure)', () => {
  it('concatenates every result\'s check_results in order', () => {
    const results = [{ check_results: [{ id: 'a' }, { id: 'b' }] }, { check_results: [{ id: 'c' }] }]
    expect(flattenCheckResults(results)).toEqual([{ id: 'a' }, { id: 'b' }, { id: 'c' }])
  })

  it('treats a v1 result with no check_results as contributing none', () => {
    expect(flattenCheckResults([{ scenario_id: 'x' }, { check_results: [{ id: 'a' }] }])).toEqual([{ id: 'a' }])
  })

  it('returns nothing for an empty result set', () => {
    expect(flattenCheckResults([])).toEqual([])
  })
})

describe('loadCoverageStatus — v1 run (no manifest)', () => {
  it('leaves coverageStatus null and checkResults empty even when results carry checks', () => withRunDir(async (runDir) => {
    const out = await loadCoverageStatus({ runDir, coverageManifest: null, scenarioResults: [{ check_results: [{ id: 'a' }] }] })
    expect(out.coverageStatus).toBeNull()
    expect(out.checkResults).toEqual([])
  }))

  it('still reads gate waivers — they are NOT gated on the manifest (Phase 2a)', () => withRunDir(async (runDir) => {
    writeFileSync(join(runDir, 'coverage_v3_metrics.json'), JSON.stringify({ gate_waivers: [{ gate: 'g1' }] }))
    const out = await loadCoverageStatus({ runDir, coverageManifest: null, scenarioResults: [] })
    expect(out.gateWaivers).toEqual([{ gate: 'g1' }])
  }))
})

describe('loadCoverageStatus — gate waivers', () => {
  it('defaults to none when coverage_v3_metrics.json is absent', () => withRunDir(async (runDir) => {
    expect((await loadCoverageStatus({ runDir, coverageManifest: null, scenarioResults: [] })).gateWaivers).toEqual([])
  }))

  it('defaults to none when the metrics artifact carries no gate_waivers key', () => withRunDir(async (runDir) => {
    writeFileSync(join(runDir, 'coverage_v3_metrics.json'), JSON.stringify({ other: true }))
    expect((await loadCoverageStatus({ runDir, coverageManifest: null, scenarioResults: [] })).gateWaivers).toEqual([])
  }))
})

describe('loadCoverageStatus — v3 unit journal', () => {
  it('reports pass from the authoritative v3 unit journal instead of applying the v2 check schema', () => withRunDir(async (runDir) => {
    writeFileSync(join(runDir, 'coverage_v3_unit_journal.json'), JSON.stringify({
      events: [
        { unit_id: 'campaign-a:master', status: 'pass' },
        { unit_id: 'campaign-b:master', status: 'pass' },
      ],
    }))

    const out = await loadCoverageStatus({ runDir, coverageManifest: V3_MANIFEST, scenarioResults: [] })

    expect(out.coverageStatus).toMatchObject({
      status: 'pass',
      counts: { source_scenarios: 2, browser_units: 2, master_checks: 2, master_pass: 2 },
    })
  }))

  it('keeps a blocked v3 unit visibly blocked', () => withRunDir(async (runDir) => {
    writeFileSync(join(runDir, 'coverage_v3_unit_journal.json'), JSON.stringify({
      events: [
        { unit_id: 'campaign-a:master', status: 'pass' },
        { unit_id: 'campaign-b:master', status: 'blocked' },
      ],
    }))

    const out = await loadCoverageStatus({ runDir, coverageManifest: V3_MANIFEST, scenarioResults: [] })
    expect(out.coverageStatus.status).toBe('blocked')
  }))

  it('keeps a flaky v3 unit visibly failed', () => withRunDir(async (runDir) => {
    writeFileSync(join(runDir, 'coverage_v3_unit_journal.json'), JSON.stringify({
      events: [
        { unit_id: 'campaign-a:master', status: 'pass' },
        { unit_id: 'campaign-b:master', status: 'flaky' },
      ],
    }))

    const out = await loadCoverageStatus({ runDir, coverageManifest: V3_MANIFEST, scenarioResults: [] })
    expect(out.coverageStatus.status).toBe('fail')
  }))

  it('does not vacuously pass a v3 manifest with no execution units', () => withRunDir(async (runDir) => {
    writeFileSync(join(runDir, 'coverage_v3_unit_journal.json'), JSON.stringify({ events: [] }))
    const manifest = { ...V3_MANIFEST, execution_units: [], checks: [] }

    const out = await loadCoverageStatus({ runDir, coverageManifest: manifest, scenarioResults: [] })
    expect(out.coverageStatus.status).toBe('partial')
  }))

  it('does not pass when one campaign has no master execution unit', () => withRunDir(async (runDir) => {
    writeFileSync(join(runDir, 'coverage_v3_unit_journal.json'), JSON.stringify({
      events: [{ unit_id: 'campaign-a:master', status: 'pass' }],
    }))
    const manifest = { ...V3_MANIFEST, execution_units: [V3_MANIFEST.execution_units[0]] }

    const out = await loadCoverageStatus({ runDir, coverageManifest: manifest, scenarioResults: [] })

    expect(out.coverageStatus.status).toBe('partial')
  }))

  it('does not award pass_with_parity for a dormant conditional canary', () => withRunDir(async (runDir) => {
    const manifest = {
      ...V3_MANIFEST,
      execution_units: [
        ...V3_MANIFEST.execution_units,
        { unit_id: 'campaign-a:canary', campaign_id: 'campaign-a', role: 'canary', route: 'browser', check_ids: ['a'], initial_status: 'conditional' },
      ],
    }
    writeFileSync(join(runDir, 'coverage_v3_unit_journal.json'), JSON.stringify({
      events: [
        { unit_id: 'campaign-a:master', status: 'pass' },
        { unit_id: 'campaign-b:master', status: 'pass' },
      ],
    }))

    const out = await loadCoverageStatus({ runDir, coverageManifest: manifest, scenarioResults: [] })
    expect(out.coverageStatus).toMatchObject({
      status: 'pass', counts: { parity_canaries: 1, parity_canaries_pass: 0, conditional_activated: 0 },
    })
  }))
})

describe('loadCoverageStatus — v2 run (manifest present)', () => {
  it('flattens each unit result\'s check_results into the summary input', () => withRunDir(async (runDir) => {
    const out = await loadCoverageStatus({
      runDir,
      coverageManifest: V2_MANIFEST,
      scenarioResults: [{ check_results: [{ check_id: 'a', status: 'pass' }] }, { check_results: [{ check_id: 'b', status: 'pass' }] }],
    })
    expect(out.checkResults).toEqual([{ check_id: 'a', status: 'pass' }, { check_id: 'b', status: 'pass' }])
    expect(out.coverageStatus).not.toBeNull()
  }))

  it('reports zero setup steps when the run has no progress artifact at all', () => withRunDir(async (runDir) => {
    const out = await loadCoverageStatus({ runDir, coverageManifest: V2_MANIFEST, scenarioResults: [] })
    expect(out.coverageStatus.counts.setup_steps_total).toBe(0)
    expect(out.coverageStatus.counts.setup_steps_done).toBe(0)
  }))

  it('counts setup steps parsed from the run\'s progress text', () => withRunDir(async (runDir) => {
    writeFileSync(join(runDir, 'test_progress.md'), V2_PROGRESS_MD)
    const out = await loadCoverageStatus({ runDir, coverageManifest: V2_MANIFEST, scenarioResults: [] })
    expect(out.coverageStatus.counts.setup_steps_total).toBe(2)
    expect(out.coverageStatus.counts.setup_steps_done).toBe(1)
  }))

  it('threads the run\'s review waiver into the summary', () => withRunDir(async (runDir) => {
    writeFileSync(join(runDir, 'review_waiver.json'), JSON.stringify({ operator: 'harry', findings: [] }))
    const out = await loadCoverageStatus({ runDir, coverageManifest: V2_MANIFEST, scenarioResults: [] })
    expect(out.coverageStatus.review_waived).toBe(true)
  }))

  it('leaves review_waived false when the run has no waiver on disk', () => withRunDir(async (runDir) => {
    const out = await loadCoverageStatus({ runDir, coverageManifest: V2_MANIFEST, scenarioResults: [] })
    expect(out.coverageStatus.review_waived).toBe(false)
  }))
})

it('marks deterministic v3 report descriptions with the generator contract version', async () => {
  const { loadCoverageStatus } = await import('../../lib/run-reporting/finalReportCoverage.mjs')
  const { mkdtemp, rm } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const runDir = await mkdtemp(join(tmpdir(), 'v3-description-report-'))
  try {
    const manifest = { coverage_contract_version: 3, content_hash: 'unchanged', campaigns: [], execution_units: [{ unit_id: 'sort:master', role: 'master', initial_status: 'pending', route: 'browser', check_ids: ['sort'] }], checks: [{ check_id: 'sort', action: 'Open Sort', oracle: 'The Sort panel appears' }] }
    const before = JSON.stringify(manifest)
    const result = await loadCoverageStatus({ runDir, coverageManifest: manifest, scenarioResults: [{ scenario_id: 'sort:master', check_results: [{ check_id: 'sort', status: 'pass' }] }] })
    expect(result.checkResults[0]).toMatchObject({ description: 'Open Sort → The Sort panel appears', checkpoint_generator_contract_version: 1 })
    expect(JSON.stringify(manifest)).toBe(before)
  } finally { await rm(runDir, { recursive: true, force: true }) }
})
