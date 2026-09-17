// qbt-campaign-report/v1 (S5.3) — the pure rollup over a feature's runs.
//
// Fixture: three runs under one key. A and B are active and share a plan sha; B carries
// a second continuation segment that admitted scenario-03; C is stamped invalidated and
// re-ran scenario-02 with a pass that must NEVER win. One feature-level legacy dir is
// listed apart. Built in-memory — no disk, so the model is asserted exactly.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, it, expect } from 'vitest'
import {
  buildCampaignReport,
  renderCampaignReportMd,
  CAMPAIGN_STATUS_PRECEDENCE,
} from '../../lib/run-reporting/campaignReport.mjs'
import { classifyRunInvalidation } from '../../lib/run-context/runInvalidation.mjs'

const U1 = 'scenario-01--Library-Report--authoring'
const U2 = 'scenario-02--Library-Report--authoring'
const U3 = 'scenario-03--Library-Report--authoring'
const RUN_A = '20260917T010000Z-aaaaaaaa'
const RUN_B = '20260917T020000Z-bbbbbbbb'
const RUN_C = '20260917T030000Z-cccccccc'
const SHA_A = 'a'.repeat(64)
const SHA_B = 'b'.repeat(64)
const GENERATED_AT = '2026-09-17T04:00:00.000Z'

const unit = (id, source) => ({ id, source_scenario_id: source, surface: 'Library-Report', mode: 'authoring', kind: 'browser' })

const MANIFEST = {
  coverage_contract_version: 2,
  source_scenarios: [
    { id: 'scenario-01', title: 'Edit keeps prompt answers' },
    { id: 'scenario-02', title: 'Save As overwrite' },
    { id: 'scenario-03', title: 'Subscribe' },
  ],
  execution_units: [unit(U1, 'scenario-01'), unit(U2, 'scenario-02'), unit(U3, 'scenario-03')],
  checks: [
    { unit_id: U2, fixture_name: 'RPT_NormalObjectPrompt__x02' },
    { unit_id: U1, fixture_name: null },
  ],
}

const taskOf = (status, ids) => ({
  status,
  scenarios: ids.map((id) => ({ id, title: null, status: 'pass' })),
})

const segment = (index, addedIds) => ({
  index, expression: addedIds.join(','), selector: { kind: 'ids', value: addedIds },
  selected_ids: addedIds, added_ids: addedIds, added_scenario_ids: addedIds.map((id) => id.split('--')[0]),
})

const scopeOf = (segments) => {
  const selected = segments.flatMap((s) => s.added_ids)
  return {
    schema_version: 1, expression: selected.join(','), selector: { kind: 'ids', value: selected },
    selected_ids: selected, excluded_ids: [], segments,
  }
}

const result = (scenario_id, status, completed_at) => ({ scenario_id, status, completed_at, steps_pass: 1, steps_total: 1 })

function runOf({ run_id, started_at, finalized_at, task, scope, results, unit_completed_at = {}, plan_sha256, invalidated = null, manifest = MANIFEST }) {
  const run = { run_id: 'BCIN-S5', started_at, finalized_at, ...(invalidated ? { invalidated } : {}) }
  return {
    run_id, run, task, scope, manifest, results, unit_completed_at, plan_sha256,
    classification: classifyRunInvalidation({ run, task, entryNames: [], dirName: run_id, underRuns: true }),
  }
}

const RUN_A_INPUT = runOf({
  run_id: RUN_A, started_at: '2026-09-17T01:00:00.000Z', finalized_at: '2026-09-17T01:30:00.000Z',
  task: taskOf('completed', [U1, U2]), scope: scopeOf([segment(1, [U1, U2])]),
  results: [result(U1, 'pass', '2026-09-17T01:10:00.000Z'), result(U2, 'fail', '2026-09-17T01:11:00.000Z')],
  plan_sha256: SHA_A,
})

const RUN_B_INPUT = runOf({
  run_id: RUN_B, started_at: '2026-09-17T02:00:00.000Z', finalized_at: '2026-09-17T02:40:00.000Z',
  task: taskOf('completed', [U1, U3]), scope: scopeOf([segment(1, [U1]), segment(2, [U3])]),
  results: [result(U1, 'pass', '2026-09-17T02:10:00.000Z'), result(U3, 'blocked', null)],
  unit_completed_at: { [U3]: '2026-09-17T02:30:00.000Z' },
  plan_sha256: SHA_A,
})

const RUN_C_INPUT = runOf({
  run_id: RUN_C, started_at: '2026-09-17T03:00:00.000Z', finalized_at: '2026-09-17T03:20:00.000Z',
  task: { ...taskOf('invalidated', [U2]), invalidated_at: '2026-09-17T03:20:00.000Z' },
  scope: scopeOf([segment(1, [U2])]),
  results: [result(U2, 'pass', '2026-09-17T03:10:00.000Z')],
  plan_sha256: SHA_B,
  invalidated: { at: '2026-09-17T03:20:00.000Z', reason: 'fixture revised', sha256: 'c'.repeat(64), reason_file: 'reason.md' },
})

const LEGACY_ROWS = [{
  dir_name: 'invalidated-review-20260910T000000Z-deadbeef', location: 'feature',
  state: 'invalidated_legacy', source: 'moved_md', detail: 'MOVED.md', invalidated_at: null,
}]

const RUNS = [RUN_A_INPUT, RUN_B_INPUT, RUN_C_INPUT]

const build = (overrides = {}) => buildCampaignReport({
  featureKey: 'BCIN-S5', runs: RUNS, legacyRows: LEGACY_ROWS, generatedAt: GENERATED_AT, ...overrides,
})

function writeEvidence(md) {
  const dir = process.env.QBT_S5_EVIDENCE_DIR
  if (!dir) return
  const target = resolve(process.cwd(), dir)
  mkdirSync(target, { recursive: true })
  writeFileSync(join(target, 'campaign_report.md'), md)
}

describe('buildCampaignReport — two active runs, one continuation segment, one invalidated run', () => {
  it('rolls two active runs and one continuation segment into one row per scenario with latest status and provenance and lists the invalidated run apart', () => {
    const model = build()
    const md = renderCampaignReportMd(model)
    writeEvidence(md)

    expect(model.scenarios.map((s) => [s.family_key, s.latest_status, s.provenance.run_id, s.provenance.segment, s.runs_seen])).toEqual([
      ['scenario-01', 'pass', RUN_B, 1, 2],
      ['scenario-02', 'fail', RUN_A, 1, 1],
      ['scenario-03', 'blocked', RUN_B, 2, 1],
    ])
    expect(model.scenarios[2].provenance.completed_at).toBe('2026-09-17T02:30:00.000Z')
    expect(model.scenarios[1].fixtures).toEqual(['RPT_NormalObjectPrompt__x02'])
    expect(model.scenarios[1].title).toBe('Save As overwrite')
    expect(model.scenarios[1].plan_differs).toBe(false)
    expect(model.invalidated_runs.map((r) => r.run_id)).toEqual([RUN_C, 'invalidated-review-20260910T000000Z-deadbeef'])
    expect(model.runs.map((r) => r.run_id)).toEqual([RUN_A, RUN_B, RUN_C])
    expect(model.runs[2].invalidation.state).toBe('invalidated')
    expect(model.runs[0].counts).toEqual(expect.objectContaining({ pass: 1, fail: 1 }))
    expect(model.runs[1]).toMatchObject({ segments: 2, task_status: 'completed', finalized_at: '2026-09-17T02:40:00.000Z', plan_sha256: SHA_A })
    expect(model).toMatchObject({ schema_version: 1, feature_key: 'BCIN-S5', generated_at: GENERATED_AT, skipped_runs: [] })

    expect(md).toMatch(/^# Campaign report — BCIN-S5$/m)
    expect(md).toMatch(/^## Runs$/m)
    expect(md).toMatch(/^## Scenarios \(latest status\)$/m)
    expect(md).toMatch(/^## Invalidated runs$/m)
    expect(md).not.toMatch(/^## Skipped runs$/m)
    expect(md).toContain('| Run | Started | Finalized | Status | Plan | Segments | Counts | Invalidation |')
    expect(md).toContain('| Scenario | Title | Latest | Provenance | Fixtures | Runs seen | Plan |')
    expect(md).toContain(`| scenario-02 | Save As overwrite | fail | ${RUN_A} · segment 1 |`)
    expect(md).toContain(`| scenario-03 | Subscribe | blocked | ${RUN_B} · segment 2 |`)
    expect(md).toContain(`- ${RUN_C} — invalidated (marker)`)
    expect(md).toContain('- invalidated-review-20260910T000000Z-deadbeef — invalidated_legacy (moved_md)')
    expect(md).toContain(`| ${RUN_A} | 2026-09-17T01:00:00.000Z | 2026-09-17T01:30:00.000Z | completed | ${'a'.repeat(12)} | 1 |`)

    expect(renderCampaignReportMd(build())).toBe(md)
    expect(buildCampaignReport({ featureKey: 'BCIN-S5', runs: [], generatedAt: GENERATED_AT })).toMatchObject({
      runs: [], scenarios: [], invalidated_runs: [], skipped_runs: [],
    })
    expect(renderCampaignReportMd(buildCampaignReport({ featureKey: 'BCIN-S5', runs: [], generatedAt: GENERATED_AT })))
      .toContain('## Invalidated runs\n\n(none)')
  })

  it('flags plan_differs when the providing run\'s plan sha differs from the newest active run and keeps it false when either is null', () => {
    const differing = build({ runs: [RUN_A_INPUT, { ...RUN_B_INPUT, plan_sha256: SHA_B }, RUN_C_INPUT] })
    const byKey = Object.fromEntries(differing.scenarios.map((s) => [s.family_key, s]))
    // scenario-02 is provided by A (sha a…) while the newest active run B carries sha b…
    expect(byKey['scenario-02'].plan_differs).toBe(true)
    expect(byKey['scenario-01'].plan_differs).toBe(false)
    expect(byKey['scenario-03'].plan_differs).toBe(false)
    const md = renderCampaignReportMd(differing)
    expect(md).toContain('| scenario-02 | Save As overwrite | fail | 20260917T010000Z-aaaaaaaa · segment 1 | RPT_NormalObjectPrompt__x02 | 1 | differs |')
    expect(md).toContain('| 1 | same |')

    const nullProvider = build({ runs: [{ ...RUN_A_INPUT, plan_sha256: null }, RUN_B_INPUT] })
    expect(nullProvider.scenarios.find((s) => s.family_key === 'scenario-02').plan_differs).toBe(false)
    const nullNewest = build({ runs: [RUN_A_INPUT, { ...RUN_B_INPUT, plan_sha256: null }] })
    expect(nullNewest.scenarios.find((s) => s.family_key === 'scenario-02').plan_differs).toBe(false)
    expect(renderCampaignReportMd(nullNewest)).toContain(`| ${RUN_B} | 2026-09-17T02:00:00.000Z | 2026-09-17T02:40:00.000Z | completed | — | 2 |`)
  })

  it('keys units by the scenarioIdOfUnitId fallback and yields empty fixtures when a run has no coverage manifest', () => {
    const bare = runOf({
      run_id: RUN_A, started_at: '2026-09-17T01:00:00.000Z', finalized_at: null,
      task: { status: 'in_progress', scenarios: [] }, scope: null, manifest: null,
      results: [result(U1, 'pass', '2026-09-17T01:10:00.000Z'), result('scenario-07--Library-Dossier--consumption', 'error', null)],
      plan_sha256: null,
    })
    const model = build({ runs: [bare], legacyRows: [] })
    expect(model.scenarios.map((s) => [s.family_key, s.title, s.latest_status, s.provenance.segment, s.fixtures])).toEqual([
      ['scenario-01', null, 'pass', 1, []],
      ['scenario-07', null, 'blocked', 1, []],
    ])
    expect(model.scenarios[1].provenance.completed_at).toBeNull()
    expect(model.runs[0]).toMatchObject({ segments: 0, task_status: 'in_progress', finalized_at: null, plan_sha256: null })
    const md = renderCampaignReportMd(model)
    expect(md).toContain(`| scenario-01 | — | pass | ${RUN_A} · segment 1 | — | 1 | same |`)
  })

  it('takes the worst status across a family\'s units in the providing run and orders precedence fail > blocked > unsupported > pass', () => {
    expect(CAMPAIGN_STATUS_PRECEDENCE).toEqual(['fail', 'blocked', 'unsupported', 'pass'])
    const twoUnitManifest = {
      ...MANIFEST,
      execution_units: [unit(U1, 'scenario-01'), unit('scenario-01--Library-Report--consumption', 'scenario-01')],
    }
    const run = runOf({
      run_id: RUN_A, started_at: '2026-09-17T01:00:00.000Z', finalized_at: null, manifest: twoUnitManifest,
      task: taskOf('completed', [U1]), scope: scopeOf([segment(1, [U1, 'scenario-01--Library-Report--consumption'])]),
      results: [
        result(U1, 'pass', '2026-09-17T01:10:00.000Z'),
        result('scenario-01--Library-Report--consumption', 'unsupported', '2026-09-17T01:05:00.000Z'),
      ],
      plan_sha256: SHA_A,
    })
    const model = build({ runs: [run], legacyRows: [] })
    expect(model.scenarios).toHaveLength(1)
    expect(model.scenarios[0]).toMatchObject({
      family_key: 'scenario-01', latest_status: 'unsupported',
      provenance: { run_id: RUN_A, segment: 1, completed_at: '2026-09-17T01:10:00.000Z' },
    })
  })

  it('breaks an equal completion instant across runs toward the newest started_at and never mutates its inputs', () => {
    const snapshot = structuredClone(RUNS)
    const tied = build({
      runs: [
        RUN_A_INPUT,
        { ...RUN_B_INPUT, results: [result(U1, 'fail', '2026-09-17T01:10:00.000Z')] },
      ],
    })
    expect(tied.scenarios[0]).toMatchObject({ family_key: 'scenario-01', latest_status: 'fail', provenance: { run_id: RUN_B } })
    expect(RUNS).toEqual(snapshot)
  })
})
