// S9 — the dashboard view model.
//
// The tests that matter here are not "does it map fields". They are the two
// claims the dashboard is built to stop making:
//
//   1. A RECOVERED phase must not read as a broken one. phase5a failed 3 gates
//      on attempt 1 and passed 17/0 on attempt 2. Rendering "3 gate failures"
//      as that phase's headline misreads a healthy run as a sick one, and that
//      misreading has already cost real time on this project.
//   2. An UNSTAMPED run must be listed and excluded, never dropped and never
//      grouped with another unstamped run. `'unknown' === 'unknown'` is true as
//      a string and false as a claim.
import { describe, it, expect } from 'vitest'
import { buildCrossRunIndex } from '../crossRunIndex.mjs'
import { foldLlmRecords } from '../llm.mjs'
import {
  DASHBOARD_VIEW_SCHEMA_VERSION,
  buildL0,
  buildFeatureTimeline,
  buildFeatureAggregate,
  buildRunDetail,
  buildPhaseErrors,
} from '../dashboard/viewModel.mjs'

// ---------------------------------------------------------------------------
// Fixtures. Shaped like BCIN-8194's real report, small enough to read.

const attempt = (n, over = {}) => ({
  attempt: n,
  key: `${over.stage ?? 'phase5a'}::${n}`,
  outcome: 'closed',
  traced: true,
  opened_at: `2026-07-28T0${n}:00:00.000Z`,
  ended_at: `2026-07-28T0${n}:30:00.000Z`,
  duration_ms: 1800000,
  steps: { ok: 2, failed: 0, skipped: 0 },
  gates: { pass: 0, fail: 0, not_yet_evaluated: 0 },
  artifacts: { declared_in: 0, declared_out: 0, missing_out: 0 },
  llm_calls: { total: 0, without_output: 0 },
  ...over,
})

const REPORT = Object.freeze({
  report_schema_version: 1,
  generated_at: '2026-07-29T09:43:41.000Z',
  run: {
    skill: 'qa-plan-orchestrator',
    feature: 'BCIN-8194',
    run_id: '20260728T034041Z-020d2b9d',
    run_key: '020d2b9d-cac6-413f-80f7-92778c917b89',
    started_at: '2026-07-28T03:41:06.650Z',
    updated_at: '2026-07-28T11:45:04.855Z',
    finalized_at: '2026-07-28T11:45:02.553Z',
    status: 'finalized',
    last_activity_at: '2026-07-28T11:45:04.922Z',
    provenance: { version_at_start: '0.15.53.0', version_drifted: true, git_sha: '46e934bb', flags: ['--figma-url'] },
    fingerprint: '001757df1c13',
  },
  stages: [
    { gate: 'phase_0_runtime_setup', stage: 'phase0', index: 0, post_completion: false, ran: true, outcome: 'closed', attempts: [attempt(1, { stage: 'phase0', key: 'phase0::1', steps: { ok: 2, failed: 0, skipped: 2 } })] },
    { gate: 'phase_4c_compress', stage: 'phase4c', index: 1, post_completion: false, ran: false, outcome: 'not_run', attempts: [] },
    {
      gate: 'phase_5a_review_refactor',
      stage: 'phase5a',
      index: 2,
      post_completion: false,
      ran: true,
      outcome: 'closed',
      attempts: [
        attempt(1, { key: 'phase5a::1', gates: { pass: 31, fail: 3, not_yet_evaluated: 0 }, steps: { ok: 4, failed: 0, skipped: 0 }, artifacts: { declared_in: 8, declared_out: 3, missing_out: 2 }, llm_calls: { total: 1, without_output: 0 } }),
        attempt(2, { key: 'phase5a::2', gates: { pass: 17, fail: 0, not_yet_evaluated: 0 }, llm_calls: { total: 1, without_output: 0 } }),
      ],
    },
    { gate: 'phase_7_finalization', stage: 'phase7', index: 3, post_completion: false, ran: true, outcome: 'closed', attempts: [attempt(1, { stage: 'phase7', key: 'phase7::1' })] },
    { gate: 'phase_8_ghost', stage: 'phase8', index: 4, post_completion: true, ran: true, outcome: 'failed', attempts: [attempt(1, { stage: 'phase8', key: 'phase8::1', outcome: 'failed' })] },
  ],
  units: [],
  artifacts: [
    {
      path: '/main/output/qa-plan-orchestrator/BCIN-8194/runs/r1/context/artifact_lookup.md',
      declared: true, present: true, bytes: 4699, sha256: 'aaa', directions: ['in', 'out'], missing: false,
      touched_by: [
        { key: 'phase0::1', direction: 'out', ts: '2026-07-28T03:57:09.900Z' },
        { key: 'phase5a::1', direction: 'in', ts: '2026-07-28T06:38:46.946Z' },
      ],
    },
    {
      path: '/main/output/qa-plan-orchestrator/BCIN-8194/runs/r1/qa_plan_final.md',
      declared: true, present: false, bytes: null, sha256: null, directions: ['out'], missing: true,
      touched_by: [{ key: 'phase7::1', direction: 'out', ts: '2026-07-28T10:06:26.986Z' }],
    },
  ],
  llm_calls: [
    { stage: 'phase5a', attempt: 1, call_id: 'phase5a::1::qa-reviewer', lifecycle: 'completed', agent_name: 'qa-reviewer', model: { value: 'opus', measurable: true, reason: null }, model_source: 'dispatch_receipt', tokens: { value: { input: 10, output: 20 }, measurable: true, reason: null }, token_source: 'estimated', duration_ms: 100, output_path: '/main/o.md', prompt_path: '/main/p.txt', manifest_path: '/main/m.json' },
    { stage: 'phase5a', attempt: 2, call_id: 'phase5a::2::qa-reviewer', lifecycle: 'completed', agent_name: 'qa-reviewer', model: { value: null, measurable: false, reason: 'no agentName' }, tokens: { value: null, measurable: false, reason: 'not observed' }, token_source: 'none', duration_ms: 200, output_path: null, prompt_path: null },
  ],
  errors: {
    failed_stages: [
      { stage: 'phase5a', attempt: 1, key: 'phase5a::1', ts: '2026-07-28T07:00:37.710Z', error: 'Error: HALT_REASON: validation-failed' },
      { stage: 'phase7', attempt: 1, key: 'phase7::1', ts: '2026-07-28T10:06:26.986Z', error: 'Error: phase-7 refuses promotion' },
      { stage: 'phase7', attempt: 1, key: 'phase7::1', ts: '2026-07-28T10:27:10.290Z', error: 'SyntaxError: Unexpected end of JSON input' },
    ],
    gate_failures: [
      { stage: 'phase5a', attempt: 1, key: 'phase5a::1', gate: 'phase5a_context_coverage_audit', ts: '2026-07-28T07:00:37.678Z', violations: ['Missing context audit row for A', 'Missing context audit row for B'] },
      { stage: 'phase5a', attempt: 1, key: 'phase5a::1', gate: 'phase5a_fixture_feasibility_gate', ts: '2026-07-28T07:00:37.678Z', violations: ['unresolved equivalence'] },
    ],
    steps_by_path: [
      { step: 'confluence_page_title', status: 'skipped', outcome_code: 'missing_env', count: 1, stages: ['phase0::1'], sample_reason: 'missing_env: confluence credentials absent: baseUrl, email, apiToken' },
      { step: 'jira_feature_summary', status: 'skipped', outcome_code: 'no_summary', count: 1, stages: ['phase0::1'], sample_reason: 'no_summary: jira returned no summary for BCIN-8194' },
    ],
  },
  metrics: {
    stages_reserved: { value: 5, measurable: true, reason: null },
    llm_tokens_total: { value: { input: 10, output: 20, total: 30 }, measurable: true, reason: null },
    llm_tokens_source: { value: 'estimated', measurable: true, reason: null },
    stop_reason: { value: null, measurable: false, reason: 'the subagent runs outside this process' },
  },
  completeness: {
    verdict: 'fail',
    evaluated: true,
    reason: null,
    violations: [
      { type: 'missing_declared_artifact', gate: 'phase_7_finalization', stage: 'phase7', attempt: 1, index: 3, detail: 'phase7::1 declared qa_plan_final.md and it is not on disk' },
      { type: 'missing_declared_artifact', gate: 'phase_7_finalization', stage: 'phase7', attempt: 1, index: 3, detail: 'phase7::1 declared qa_plan_final.md and it is not on disk' },
    ],
  },
  trace_health: { lines_total: 331, unparsable_lines: 0, write_failures: [] },
})

describe('ablation experiment identity', () => {
  it('projects experiment metadata into the run detail without defaults', () => {
    const experiment = {
      experiment_id: 'qpo-ablation-v4', arm_id: 'template-only', trial_id: 'smoke-1',
      source_snapshot_sha256: 'b'.repeat(64), workflow_id: 'template-direct-v1',
      subagent_budget: 1, subagent_calls_used: 1,
    }
    const detail = buildRunDetail({
      report: { ...REPORT, run: { ...REPORT.run, provenance: { ...REPORT.run.provenance, experiment } } },
    })
    expect(detail.run.experiment).toEqual(experiment)
    expect(buildRunDetail({ report: REPORT }).run.experiment).toBeNull()
  })
})

const PHASE_NOTES = Object.freeze({
  phase_4c_compress: { label: 'P4c', note: 'conditional — exhaustive mode only.' },
  phase_5a_review_refactor: { label: 'P5a', note: 'qa-reviewer then qa-refactor loop until accept' },
})

// Two pre-S0 runs (no version, unknown fingerprint) and two stamped ones —
// BCIN-8194's real population, in the shape indexIo hands over.
const indexRow = (over) => ({
  skill: 'qa-plan-orchestrator',
  feature: 'BCIN-8194',
  status: 'finalized',
  started_at: '2026-07-17T01:14:13.000Z',
  finalized_at: '2026-07-17T05:00:00.000Z',
  provenance_readable: true,
  version: null,
  version_drifted: false,
  fingerprint: 'unknown',
  indexed: true,
  index_reason: null,
  gate_verdict: 'fail',
  gate_violations: 14,
  metrics: { scenarios: { value: 40, measurable: true, reason: null } },
  ...over,
})

// Each `started_at` matches the timestamp its run id encodes. They used to all
// carry indexRow's single default, which made every ordering assertion here a
// test of Array.prototype.sort's stability rather than of the comparator.
const INDEX_ROWS = [
  indexRow({ run_id: '20260717T011413Z-6d796d22', started_at: '2026-07-17T01:14:13.000Z', gate_violations: 14 }),
  indexRow({ run_id: '20260724T084616Z-bd9fc994', started_at: '2026-07-24T08:46:16.000Z', gate_violations: 15 }),
  indexRow({ run_id: '20260727T111947Z-b9510658', started_at: '2026-07-27T11:19:47.000Z', status: 'abandoned', finalized_at: null, version: '0.15.53.0', fingerprint: 'fdaf65fa148d', gate_violations: 2 }),
  indexRow({ run_id: '20260728T034041Z-020d2b9d', started_at: '2026-07-28T03:40:41.000Z', version: '0.15.53.0', fingerprint: '001757df1c13', gate_violations: 4 }),
]

const INDEX = buildCrossRunIndex(INDEX_ROWS, { floor: null })

const phaseOf = (detail, stage) => detail.phases.find((row) => row.stage === stage)

// ---------------------------------------------------------------------------

describe('buildL0', () => {
  const l0 = buildL0(INDEX)

  it('stamps the view schema so a stale cached page is detectable', () => {
    expect(l0.schema_version).toBe(DASHBOARD_VIEW_SCHEMA_VERSION)
  })

  it('lists every run, including the two that predate the provenance stamp', () => {
    const runIds = l0.features.flatMap((feature) => feature.runs.map((run) => run.run_id))
    expect(runIds).toHaveLength(4)
    expect(runIds).toContain('20260717T011413Z-6d796d22')
    expect(runIds).toContain('20260724T084616Z-bd9fc994')
  })

  it('excludes the unstamped runs from the aggregate population while still listing them', () => {
    const feature = l0.features[0]
    expect(feature.run_count).toBe(4)
    expect(feature.population).toBe(2)
    expect(l0.totals.runs).toBe(4)
    expect(l0.totals.population).toBe(2)
  })

  it('labels each excluded run with its verdict and remediation, never a blank', () => {
    const unstamped = buildL0(INDEX).features[0].runs.filter((run) => !run.admitted)
    expect(unstamped).toHaveLength(2)
    for (const run of unstamped) {
      expect(run.admission.verdict).toBe('unstamped')
      expect(run.admission.label).toBe('unstamped')
      expect(run.admission.reason).toMatch(/recorded no version/)
      expect(run.version_label).toBe('unstamped')
    }
  })

  // The ~100 KB budget stops being prose here: the L1 timeline shows each run's
  // record size beside it, so the number an operator reads is a measurement of a
  // file rather than a sentence in a header. Reported, never gated —
  // BCIN-8194's record is already over the budget, so a ratchet would fail on
  // day one and be switched off the same day.
  it('carries each run\'s durable record size onto the board', () => {
    const sized = buildL0(buildCrossRunIndex(
      [indexRow({ run_id: '20260728T034041Z-020d2b9d', durable_bytes: 103_476 })],
      { floor: null },
    ))

    expect(sized.features[0].runs[0].durable_bytes).toBe(103_476)
  })

  it('shows a null size rather than a zero for a run nothing measured', () => {
    for (const run of l0.features[0].runs) expect(run.durable_bytes).toBeNull()
  })

  it('gives the two unknown fingerprints a null cohort so no group-by can pair them', () => {
    const unstamped = buildL0(INDEX).features[0].runs.filter((run) => !run.admitted)
    expect(unstamped.map((run) => run.cohort_key)).toEqual([null, null])
    // The whole point: the sentinel is a string, so a naive group-by would make
    // these two a cohort of 2 and print an assumption as a finding.
    const cohortKeys = l0.cohorts.map((cohort) => cohort.cohort_key)
    expect(cohortKeys).not.toContain('unknown')
    expect(cohortKeys).not.toContain(null)
  })

  it('counts exclusions by reason, because the remediations differ', () => {
    expect(l0.totals.excluded_by_verdict).toEqual({ unstamped: 2 })
  })

  it('survives a null index rather than throwing at the render layer', () => {
    const empty = buildL0(null)
    expect(empty.features).toEqual([])
    expect(empty.totals.runs).toBe(0)
  })

  // Guard, not a validation layer. `buildCrossRunIndex` always yields an array,
  // so this is unreachable from the one caller that exists today — and the
  // module already treats every OTHER list this way (`list()`), so the one
  // place that reaches for `.map` directly is an inconsistency, not a decision.
  it('treats a non-array `features` as no features rather than throwing', () => {
    for (const features of [{}, 'phase5a', 7]) {
      expect(() => buildL0({ features }), JSON.stringify(features)).not.toThrow()
      expect(buildL0({ features }).features).toEqual([])
    }
  })
})

// One feature key, worked by two skills. crossRunIndex groups by
// `${skill}|${feature}`, so BCIN-8194 arrives as two unrelated tracks — the
// plan and the browser run against it — and an operator looking for "what
// happened to BCIN-8194" had to know to look in two places and could not see
// them side by side.
const CROSS_SKILL_INDEX = buildCrossRunIndex([
  ...INDEX_ROWS,
  indexRow({
    skill: 'qa-browser-test',
    run_id: '20260729T010000Z-aaaaaaaa',
    started_at: '2026-07-29T01:00:00.000Z',
    status: 'in_progress',
    finalized_at: null,
    version: '0.15.53.0',
    fingerprint: '001757df1c13',
    gate_verdict: 'pass',
    gate_violations: 0,
  }),
], { floor: null })

describe('buildL0 — aggregation by feature key', () => {
  const l0 = buildL0(CROSS_SKILL_INDEX)

  it('shows one row per feature key, not one per skill-and-feature pair', () => {
    expect(l0.features).toHaveLength(1)
    expect(l0.features[0].feature).toBe('BCIN-8194')
  })

  it('nests the per-skill tracks rather than discarding them', () => {
    expect(l0.features[0].skills.map((track) => track.skill).sort())
      .toEqual(['qa-browser-test', 'qa-plan-orchestrator'])
  })

  it('sums run counts and populations across the skills that worked the feature', () => {
    expect(l0.features[0].run_count).toBe(5)
    expect(l0.features[0].population).toBe(3)
  })

  it('carries every run at the feature level so a filter can see them all', () => {
    expect(l0.features[0].runs).toHaveLength(5)
    expect(l0.features[0].runs.map((run) => run.skill)).toContain('qa-browser-test')
  })

  // Reversed on the operator's instruction: the board's job is "what has been
  // happening", and the most recent run is the one being asked about. The
  // trade-off is real and was accepted — a feature no longer reads top-to-bottom
  // as a chronology, so the plan run appears BELOW the browser run that consumed
  // its output.
  it('orders the runs newest-first across skills', () => {
    const startedAt = l0.features[0].runs.map((run) => run.started_at)
    expect(startedAt).toEqual([...startedAt].sort().reverse())
  })

  // A run with no start time is not a run from the beginning of time. Under
  // ascending order it sorted last; under descending it must STILL sort last,
  // which means the sentinel has to flip with the direction rather than being
  // reversed along with everything else.
  it('sorts a run with no start time last, not first, under the new direction', () => {
    const withUndated = buildL0(buildCrossRunIndex([
      ...INDEX_ROWS,
      indexRow({ run_id: '00000000T000000Z-undated', started_at: null }),
    ], { floor: null }))

    const ids = withUndated.features[0].runs.map((run) => run.run_id)
    expect(ids[ids.length - 1]).toBe('00000000T000000Z-undated')
  })

  // Silently redefining a number the CLI also prints would make the dashboard
  // and `runTrace.mjs index` disagree — the one thing README.md promises they
  // never do. Both counts are reported instead.
  it('reports feature KEYS beside the index’s own skill-and-feature count', () => {
    expect(l0.totals.feature_keys).toBe(1)
    expect(l0.totals.features).toBe(2)
  })

  it('raises needs_attention at the feature level when any skill’s run needs it', () => {
    expect(l0.features[0].needs_attention).toBe(true)
  })

  it('still renders a feature only one skill has ever worked', () => {
    const single = buildL0(INDEX)
    expect(single.features).toHaveLength(1)
    expect(single.features[0].skills).toHaveLength(1)
    expect(single.features[0].run_count).toBe(4)
  })
})

// A board sorted by feature key answers "where is BCIN-8194". A board sorted by
// recency answers "what has been happening", which is what an operator opens it
// for. The first question is now the search box's job.
describe('buildL0 — feature ordering', () => {
  const ORDERING_INDEX = buildCrossRunIndex([
    indexRow({ feature: 'ZZZZ-0001', run_id: 'run-newest', started_at: '2026-07-30T10:00:00.000Z' }),
    indexRow({ feature: 'AAAA-0001', run_id: 'run-oldest', started_at: '2026-07-01T10:00:00.000Z' }),
    indexRow({ feature: 'MMMM-0001', run_id: 'run-middle', started_at: '2026-07-15T10:00:00.000Z' }),
  ], { floor: null })

  it('orders features by their most recent run, newest first — not alphabetically', () => {
    expect(buildL0(ORDERING_INDEX).features.map((feature) => feature.feature))
      .toEqual(['ZZZZ-0001', 'MMMM-0001', 'AAAA-0001'])
  })

  // Two features whose newest run is the same instant must not swap places
  // between two renders of the same index. The key breaks the tie.
  it('breaks a tie on the feature key, so the order is total and stable', () => {
    const tied = buildCrossRunIndex([
      indexRow({ feature: 'BBBB-0001', run_id: 'run-b', started_at: '2026-07-30T10:00:00.000Z' }),
      indexRow({ feature: 'AAAA-0001', run_id: 'run-a', started_at: '2026-07-30T10:00:00.000Z' }),
    ], { floor: null })

    expect(buildL0(tied).features.map((feature) => feature.feature)).toEqual(['AAAA-0001', 'BBBB-0001'])
  })

  it('puts a feature whose runs carry no start time last rather than first', () => {
    const undated = buildCrossRunIndex([
      indexRow({ feature: 'AAAA-0001', run_id: 'run-a', started_at: null }),
      indexRow({ feature: 'ZZZZ-0001', run_id: 'run-z', started_at: '2026-07-01T10:00:00.000Z' }),
    ], { floor: null })

    expect(buildL0(undated).features.map((feature) => feature.feature)).toEqual(['ZZZZ-0001', 'AAAA-0001'])
  })
})

// The board could not previously say which runs had been annotated, so the one
// human-written thing in the whole tool was invisible until you clicked into a
// run. The counts arrive as an ARGUMENT: this module is inside the purity gate
// and may not read the store itself.
describe('buildL0 — annotated runs are tagged', () => {
  const COUNTS = {
    'qa-plan-orchestrator|BCIN-8194|20260728T034041Z-020d2b9d': { total: 2, note: 1, error: 1, blocker: 0, max_severity: 'error' },
    'qa-browser-test|BCIN-8194|20260729T010000Z-aaaaaaaa': { total: 1, note: 0, error: 0, blocker: 1, max_severity: 'blocker' },
  }
  const FEATURE_COUNTS = { 'BCIN-8194': { total: 3, note: 1, error: 1, blocker: 1, max_severity: 'blocker' } }

  const l0 = buildL0(CROSS_SKILL_INDEX, { countsByRun: COUNTS, countsByFeature: FEATURE_COUNTS })

  it('attaches the tally to the run it was written against', () => {
    const annotated = l0.features[0].runs.find((run) => run.run_id === '20260728T034041Z-020d2b9d')
    expect(annotated.annotations).toEqual({ total: 2, note: 1, error: 1, blocker: 0, max_severity: 'error' })
  })

  it('leaves an un-annotated run with a null tally, not a zeroed one', () => {
    const plain = l0.features[0].runs.find((run) => run.run_id === '20260717T011413Z-6d796d22')
    expect(plain.annotations).toBeNull()
  })

  it('attaches the feature-level tally so the board row can carry one tag', () => {
    expect(l0.features[0].annotations.total).toBe(3)
    expect(l0.features[0].annotations.max_severity).toBe('blocker')
  })

  it('keys runs by all three coordinates, so one skill’s note never tags another’s run', () => {
    const browserRun = l0.features[0].runs.find((run) => run.skill === 'qa-browser-test')
    expect(browserRun.annotations.max_severity).toBe('blocker')
    expect(browserRun.annotations.total).toBe(1)
  })

  // The counts are optional: /api/index must still answer when the annotation
  // store is absent or unreadable, and a board with no tags is correct then.
  it('renders every run with a null tally when no counts are supplied', () => {
    const untagged = buildL0(CROSS_SKILL_INDEX)
    expect(untagged.features[0].runs.every((run) => run.annotations === null)).toBe(true)
    expect(untagged.features[0].annotations).toBeNull()
  })
})

describe('buildFeatureAggregate', () => {
  it('returns every skill’s runs for one feature key, newest first', () => {
    const aggregate = buildFeatureAggregate(CROSS_SKILL_INDEX, { feature: 'BCIN-8194' })
    expect(aggregate.runs).toHaveLength(5)
    expect(aggregate.runs[0].skill).toBe('qa-browser-test')
    expect(aggregate.skills.map((track) => track.skill).sort())
      .toEqual(['qa-browser-test', 'qa-plan-orchestrator'])
  })

  it('keeps each run addressable by its own (skill, feature, run_id) coordinates', () => {
    const aggregate = buildFeatureAggregate(CROSS_SKILL_INDEX, { feature: 'BCIN-8194' })
    for (const run of aggregate.runs) {
      expect(run.skill).toBeTruthy()
      expect(run.feature).toBe('BCIN-8194')
      expect(run.run_id).toBeTruthy()
    }
  })

  it('answers null for a feature key the index does not hold', () => {
    expect(buildFeatureAggregate(CROSS_SKILL_INDEX, { feature: 'NOPE-1' })).toBeNull()
  })

  it('does not merge two skills into one metrics population claim', () => {
    const aggregate = buildFeatureAggregate(CROSS_SKILL_INDEX, { feature: 'BCIN-8194' })
    expect(aggregate.skills.find((track) => track.skill === 'qa-browser-test').population).toBe(1)
    expect(aggregate.skills.find((track) => track.skill === 'qa-plan-orchestrator').population).toBe(2)
  })

  it('tags an annotated run here too, from the same counts the board uses', () => {
    const aggregate = buildFeatureAggregate(CROSS_SKILL_INDEX, { feature: 'BCIN-8194' }, {
      countsByRun: { 'qa-browser-test|BCIN-8194|20260729T010000Z-aaaaaaaa': { total: 1, note: 0, error: 0, blocker: 1, max_severity: 'blocker' } },
    })
    expect(aggregate.runs[0].annotations.max_severity).toBe('blocker')
    expect(aggregate.runs[1].annotations).toBeNull()
  })
})

describe('buildFeatureTimeline', () => {
  it('returns the one feature asked for, with its runs newest-first', () => {
    const timeline = buildFeatureTimeline(INDEX, { skill: 'qa-plan-orchestrator', feature: 'BCIN-8194' })
    expect(timeline.runs.map((run) => run.run_id)).toEqual([
      '20260728T034041Z-020d2b9d',
      '20260727T111947Z-b9510658',
      '20260724T084616Z-bd9fc994',
      '20260717T011413Z-6d796d22',
    ])
    expect(timeline.population).toBe(2)
    expect(timeline.run_count).toBe(4)
  })

  it('answers null for a feature that is not in the index, rather than an empty timeline', () => {
    // An empty timeline and an absent feature look identical on screen, and only
    // one of them means "you typed the wrong key".
    expect(buildFeatureTimeline(INDEX, { skill: 'qa-plan-orchestrator', feature: 'NOPE-1' })).toBeNull()
  })

  it('carries no delta, trend or sparkline field — n=2 across two git shas is not a trend', () => {
    const timeline = buildFeatureTimeline(INDEX, { skill: 'qa-plan-orchestrator', feature: 'BCIN-8194' })
    const serialized = JSON.stringify(timeline)
    for (const banned of ['delta', 'sparkline', 'trend']) {
      expect(serialized.toLowerCase()).not.toContain(banned)
    }
  })
})

describe('buildPhaseErrors', () => {
  const errors = buildPhaseErrors(REPORT)

  it('files every failed stage, gate failure and skipped step under its own phase', () => {
    expect(errors.phase5a.failures).toHaveLength(1)
    expect(errors.phase5a.gate_failures).toHaveLength(2)
    expect(errors.phase7.failures).toHaveLength(2)
    expect(errors.phase0.steps).toHaveLength(2)
  })

  it('keeps the bare SyntaxError — an error with no code is still an error', () => {
    expect(errors.phase7.failures.map((row) => row.error)).toContain('SyntaxError: Unexpected end of JSON input')
  })

  it('carries each skipped step\'s reason, not just its status', () => {
    const skipped = errors.phase0.steps.find((row) => row.step === 'confluence_page_title')
    expect(skipped.sample_reason).toMatch(/confluence credentials absent/)
  })

  it('files completeness violations separately from recorded errors', () => {
    // Different claims: a recorded error is history, a completeness violation is
    // still true at finalize. Merging them would make a recovered phase look
    // permanently broken and a broken one look merely historical.
    expect(errors.phase7.completeness).toHaveLength(2)
    expect(errors.phase5a.completeness).toEqual([])
  })

  it('uses a null-prototype bucket so a stage named __proto__ cannot poison it', () => {
    expect(Object.getPrototypeOf(errors)).toBeNull()
  })

  it('returns an empty bucket rather than throwing on a report with no errors section', () => {
    expect(buildPhaseErrors({})).toEqual(Object.create(null))
  })
})

describe('buildPhaseErrors — current phase halt attribution', () => {
  const report = {
    errors: {
      failed_stages: [
        { stage: 'phase2_5', attempt: 1, key: 'phase2_5::1', error: 'collapse validation failed' },
        { stage: 'phase7', attempt: 1, key: 'phase7::1', error: 'promotion refused' },
      ],
      gate_failures: [],
      steps_by_path: [{
        step: 'phase_halt', status: 'failed', outcome_code: null, count: 2,
        stages: ['phase2_5::1', 'phase7::1'], sample_reason: 'collapse validation failed',
        occurrences: [
          { stage: 'phase2_5', attempt: 1, key: 'phase2_5::1', reason: 'collapse validation failed' },
          { stage: 'phase7', attempt: 1, key: 'phase7::1', reason: 'promotion refused' },
        ],
      }],
    },
  }

  it('specializes the shared path to each phase instead of reusing the first historical reason', () => {
    const errors = buildPhaseErrors(report)
    expect(errors.phase2_5.steps[0]).toMatchObject({ count: 1, sample_reason: 'collapse validation failed' })
    expect(errors.phase7.steps[0]).toMatchObject({ count: 1, sample_reason: 'promotion refused' })
  })

  it('specializes legacy halt rows from failed-stage evidence when occurrences are absent', () => {
    const legacy = {
      errors: {
        ...report.errors,
        steps_by_path: [{
          step: 'phase_halt', status: 'failed', outcome_code: null, count: 2,
          stages: ['phase2_5::1', 'phase7::1'], sample_reason: 'collapse validation failed',
        }],
      },
    }

    const errors = buildPhaseErrors(legacy)
    expect(errors.phase2_5.steps[0]).toMatchObject({
      count: 1, stages: ['phase2_5::1'], sample_reason: 'collapse validation failed',
    })
    expect(errors.phase7.steps[0]).toMatchObject({
      count: 1, stages: ['phase7::1'], sample_reason: 'promotion refused',
    })
  })

  it('counts a paired failed stage and terminal phase_halt step as one causal refusal', () => {
    const stages = ['phase2_5', 'phase7'].map((stage, index) => ({
      gate: stage, stage, index, post_completion: false, ran: true, outcome: 'failed',
      attempts: [attempt(1, { stage, key: `${stage}::1`, outcome: 'failed', steps: { ok: 0, failed: 1, skipped: 0 } })],
    }))
    const detail = buildRunDetail({ report: { ...REPORT, ...report, stages } })
    expect(phaseOf(detail, 'phase2_5').totals.errors_recorded).toBe(1)
    expect(phaseOf(detail, 'phase7').totals.errors_recorded).toBe(1)
  })
})

describe('buildRunDetail — the phase ledger', () => {
  const detail = buildRunDetail({ report: REPORT, phaseNotes: PHASE_NOTES })

  it('renders every reserved phase, in pipeline order, run or not', () => {
    expect(detail.phases.map((row) => row.stage)).toEqual(['phase0', 'phase4c', 'phase5a', 'phase7', 'phase8'])
  })

  it('gives a not_run phase a reason instead of a blank row', () => {
    const phase4c = phaseOf(detail, 'phase4c')
    expect(phase4c.disposition).toBe('not_run')
    expect(phase4c.note).toBe('conditional — exhaustive mode only.')
    expect(phase4c.label).toBe('P4c')
    expect(phase4c.not_run_reason).toMatch(/reserved/)
    expect(phase4c.disposition_label).toMatch(/never opened/)
  })

  it('states plainly that a not_run phase is not a failure', () => {
    expect(phaseOf(detail, 'phase4c').is_failure).toBe(false)
  })

  it('falls back to the stage id when no phase note is supplied', () => {
    const phase7 = phaseOf(detail, 'phase7')
    expect(phase7.label).toBe('phase7')
    expect(phase7.note).toBeNull()
  })
})

describe('buildRunDetail — execution contract dictates the dashboard', () => {
  it('exposes v3 explicitly and removes inactive v2 artifacts from every panel', () => {
    const v2Path = '/main/output/qa-browser-test/BCIN-8194/runs/r1/test_progress.md'
    const report = {
      ...REPORT,
      stages: [...REPORT.stages, {
        gate: 'dependency_classification', stage: 'dependency_classification', index: 5,
        post_completion: false, ran: true, outcome: 'closed',
        attempts: [attempt(1, { stage: 'dependency_classification', key: 'dependency_classification::1' })],
      }],
      artifacts: [{
        path: v2Path,
        declared: true,
        present: false,
        bytes: null,
        sha256: null,
        directions: ['out'],
        missing: true,
        touched_by: [{ key: 'phase5a::1', direction: 'out', ts: null }],
      }],
    }
    const detail = buildRunDetail({
      report,
      scanned: { files: [{
        path: '/main/output/qa-browser-test/BCIN-8194/runs/r1/objects_to_create/shards/strategy_objects-01.json',
        rel_path: 'objects_to_create/shards/strategy_objects-01.json', bytes: 42, mtime: '2026-08-02T00:00:00Z',
      }, {
        path: '/main/output/qa-browser-test/BCIN-8194/runs/r1/objects_to_create.json',
        rel_path: 'objects_to_create.json', bytes: 42, mtime: '2026-08-02T00:00:00Z',
      }, {
        path: '/main/output/qa-browser-test/BCIN-8194/runs/r1/review_result.md',
        rel_path: 'review_result.md', bytes: 42, mtime: '2026-08-02T00:00:00Z',
      }], errors: [], truncated: null },
      executionContract: {
        version: 3,
        label: 'v3',
        status: 'valid',
        source: '/main/coverage_execution_manifest.json',
        contradictions: [],
      },
    })

    expect(detail.execution_contract).toMatchObject({ version: 3, label: 'v3', status: 'valid' })
    expect(detail.artifacts.map((row) => row.path)).not.toContain(v2Path)
    expect(detail.artifacts.map((row) => row.rel_path)).not.toContain('objects_to_create.json')
    expect(detail.artifacts.map((row) => row.rel_path)).not.toContain('review_result.md')
    expect(detail.phases.flatMap((phase) => phase.artifacts.out).map((row) => row.path)).not.toContain(v2Path)
    expect(detail.phases.find((phase) => phase.stage === 'dependency_classification').artifacts.out)
      .toEqual(expect.arrayContaining([expect.objectContaining({ name: 'strategy_objects-01.json', present: true })]))
  })

  it('stops rendering version-specific artifacts when the contract is mixed', () => {
    const detail = buildRunDetail({
      report: REPORT,
      scanned: { files: [
        { path: '/run/test_progress/manifest.json', rel_path: 'test_progress/manifest.json', bytes: 1 },
        { path: '/run/coverage_v3_metrics.json', rel_path: 'coverage_v3_metrics.json', bytes: 1 },
        { path: '/run/run.json', rel_path: 'run.json', bytes: 1 },
      ], errors: [], truncated: null },
      executionContract: { version: 3, label: 'v3', status: 'invalid_mixed', contradictions: ['mixed'] },
    })
    const rendered = detail.artifacts.map((row) => row.rel_path).filter(Boolean)
    expect(rendered).toEqual(['run.json'])
  })

  it('carries proxy, inventory, and lane evidence through one view model', () => {
    const runtimeEvidence = {
      browserConnectivity: { status: 'ready', mode: 'direct', used_proxy: null },
      inventoryReuse: { status: 'valid', store_path: '/inventory' },
      laneAccounts: { mode: 'parallel', effective_lane_count: 2 },
    }
    expect(buildRunDetail({ report: REPORT, runtimeEvidence }).runtime_evidence).toEqual({
      browser_connectivity: runtimeEvidence.browserConnectivity,
      inventory_reuse: runtimeEvidence.inventoryReuse,
      lane_accounts: runtimeEvidence.laneAccounts,
    })
  })
})

describe('buildRunDetail — resolved workflow context', () => {
  it('marks return_to_phase as historical and resolved when the phase closed', () => {
    const report = {
      ...REPORT,
      stages: [{
        gate: 'phase_5b_checkpoint_refactor', stage: 'phase5b', index: 0, post_completion: false,
        ran: true, outcome: 'closed', attempts: [attempt(1, { stage: 'phase5b', key: 'phase5b::1' })],
      }],
      invocations: [{
        key: 'phase5b::1', stage: 'phase5b', attempt: 1, entry: 'runPhase.mjs phase5b',
        params: { return_to_phase: 'phase5a' }, prompt_paths: [], manifest_path: null,
      }],
    }

    const [phase] = buildRunDetail({ report }).phases
    expect(phase.return_resolution).toEqual({
      target: 'phase5a',
      status: 'resolved',
      reason: 'historical invocation input — phase5b subsequently closed',
    })
  })

  it('explains Phase 0.5 closure when Figma evidence was carried forward', () => {
    const report = {
      ...REPORT,
      run: {
        ...REPORT.run,
        provenance: {
          ...REPORT.run.provenance,
          evidence_reused_from: '20260717T011413Z-6d796d22',
          evidence_reuse: {
            source_run_id: '20260717T011413Z-6d796d22',
            families_reused: ['figma'],
            families_refetched: ['jira', 'github'],
          },
        },
      },
      stages: [{
        gate: 'phase_0_5_ux_preflight', stage: 'phase0_5', index: 0, post_completion: false,
        ran: true, outcome: 'closed', attempts: [attempt(1, { stage: 'phase0_5', key: 'phase0_5::1' })],
      }],
    }

    const detail = buildRunDetail({ report })
    expect(detail.run.evidence_reuse.families_reused).toEqual(['figma'])
    expect(detail.phases[0].closure_context).toEqual({
      mode: 'carried_evidence',
      source_run_id: '20260717T011413Z-6d796d22',
      reason: 'Figma evidence was carried forward; live Figma authentication was not rerun',
    })
  })
})

describe('buildRunDetail — recovery is legible', () => {
  const detail = buildRunDetail({ report: REPORT, phaseNotes: PHASE_NOTES })
  const phase5a = phaseOf(detail, 'phase5a')

  it('reports the phase outcome as the LAST attempt\'s, not the worst attempt\'s', () => {
    expect(phase5a.outcome).toBe('closed')
    expect(phase5a.is_failure).toBe(false)
  })

  it('classifies a fail-then-pass phase as recovered, never as failed', () => {
    expect(phase5a.disposition).toBe('closed_recovered')
    expect(phase5a.recovery).toEqual({
      mode: 'across_attempts',
      resolved_on_attempt: 2,
      attempts_total: 2,
      cleared_gate_failures: 3,
      first_attempt: { attempt: 1, pass: 31, fail: 3 },
      final_attempt: { attempt: 2, pass: 17, fail: 0 },
    })
  })

  it('names the attempt that actually failed, which is not always attempt 1', () => {
    // phase5b can return the pipeline to phase5a, so a phase can pass a round,
    // be re-entered, fail, and pass again. Saying "7 gate failures on attempt 1"
    // about an attempt that had zero is the same class of misstatement as
    // calling a recovered phase broken — a number attached to the wrong noun.
    const stage = {
      gate: 'g', stage: 'phaseX', index: 0, post_completion: false, ran: true, outcome: 'closed',
      attempts: [
        attempt(1, { stage: 'phaseX', key: 'phaseX::1' }),
        attempt(2, { stage: 'phaseX', key: 'phaseX::2', gates: { pass: 4, fail: 7, not_yet_evaluated: 0 } }),
        attempt(3, { stage: 'phaseX', key: 'phaseX::3', gates: { pass: 9, fail: 0, not_yet_evaluated: 0 } }),
      ],
    }
    const detail = buildRunDetail({ report: { ...REPORT, stages: [stage] } })
    const phase = phaseOf(detail, 'phaseX')
    expect(phase.recovery.first_attempt).toEqual({ attempt: 2, pass: 4, fail: 7 })
    expect(phase.disposition_label).toBe('recovered on attempt 3 of 3 — 7 gate failures on attempt 2, 0 on attempt 3')
  })

  // Guard, not a validation layer. `attemptsFromCost` sorts and de-dupes, so no
  // report the pipeline writes has attempts out of order or repeated — it takes
  // a human editing run_report.json, which the server then serves VERBATIM.
  // "final" is decided by POSITION, so an out-of-order list crowns the wrong
  // attempt and a repeated one yields "…on attempt 2, 0 on attempt 2": a
  // sentence that reads as a fact and states nothing.
  it('orders attempts by number, so a hand-edited report cannot crown the wrong one', () => {
    const stage = {
      gate: 'g', stage: 'phaseX', index: 0, post_completion: false, ran: true, outcome: 'closed',
      attempts: [
        attempt(2, { stage: 'phaseX', key: 'phaseX::2', gates: { pass: 9, fail: 0, not_yet_evaluated: 0 } }),
        attempt(1, { stage: 'phaseX', key: 'phaseX::1', gates: { pass: 4, fail: 7, not_yet_evaluated: 0 } }),
      ],
    }
    const phase = phaseOf(buildRunDetail({ report: { ...REPORT, stages: [stage] } }), 'phaseX')

    expect(phase.attempts.map((row) => row.attempt)).toEqual([1, 2])
    expect(phase.attempts.map((row) => row.standing)).toEqual(['superseded', 'final'])
    expect(phase.disposition_label).toBe('recovered on attempt 2 of 2 — 7 gate failures on attempt 1, 0 on attempt 2')
  })

  it('folds a repeated attempt number instead of narrating a transition to itself', () => {
    const stage = {
      gate: 'g', stage: 'phaseX', index: 0, post_completion: false, ran: true, outcome: 'closed',
      attempts: [
        attempt(2, { stage: 'phaseX', key: 'phaseX::2', gates: { pass: 4, fail: 7, not_yet_evaluated: 0 } }),
        attempt(2, { stage: 'phaseX', key: 'phaseX::2', gates: { pass: 9, fail: 0, not_yet_evaluated: 0 } }),
      ],
    }
    const phase = phaseOf(buildRunDetail({ report: { ...REPORT, stages: [stage] } }), 'phaseX')

    expect(phase.attempts.map((row) => row.attempt)).toEqual([2])
    expect(phase.recovery).toBeNull()
    expect(phase.disposition_label).not.toMatch(/on attempt 2, 0 on attempt 2/)
  })

  // The fold must not become its own silent deletion. `Number(undefined)` is
  // NaN and a Map treats every NaN as ONE key, so folding on the coerced number
  // collapses every unnumbered row into the last one — three attempts render as
  // "its single attempt", and the two that vanished leave no trace. A row whose
  // number cannot be read is unorderable, not identical to the next such row.
  it('keeps attempts whose number is unreadable instead of folding them together', () => {
    const stage = {
      gate: 'g', stage: 'phaseX', index: 0, post_completion: false, ran: true, outcome: 'closed',
      attempts: [
        attempt(1, { stage: 'phaseX', key: 'phaseX::1', attempt: undefined }),
        attempt(2, { stage: 'phaseX', key: 'phaseX::2', attempt: null }),
        attempt(3, { stage: 'phaseX', key: 'phaseX::3', attempt: 'two' }),
      ],
    }
    const phase = phaseOf(buildRunDetail({ report: { ...REPORT, stages: [stage] } }), 'phaseX')

    expect(phase.attempts).toHaveLength(3)
    expect(phase.attempts.map((row) => row.key)).toEqual(['phaseX::1', 'phaseX::2', 'phaseX::3'])
  })

  // A hand edit quotes its numbers as often as not. Treating `"1"` as
  // unorderable would sort it AFTER a numeric 2 and crown it final.
  it('reads a quoted attempt number as the number it is', () => {
    const stage = {
      gate: 'g', stage: 'phaseX', index: 0, post_completion: false, ran: true, outcome: 'closed',
      attempts: [
        attempt(2, { stage: 'phaseX', key: 'phaseX::2', gates: { pass: 9, fail: 0, not_yet_evaluated: 0 } }),
        attempt(1, { stage: 'phaseX', key: 'phaseX::1', attempt: '1', gates: { pass: 4, fail: 7, not_yet_evaluated: 0 } }),
      ],
    }
    const phase = phaseOf(buildRunDetail({ report: { ...REPORT, stages: [stage] } }), 'phaseX')

    expect(phase.attempts.map((row) => row.key)).toEqual(['phaseX::1', 'phaseX::2'])
    expect(phase.attempts.map((row) => row.standing)).toEqual(['superseded', 'final'])
  })

  // `Number(null)` is 0 — a finite number, and one a qa-browser-test manifest
  // genuinely uses for derived events. Coercing would fold a null onto a real
  // attempt 0 and call them one attempt.
  it('does not fold a null attempt onto a real attempt 0', () => {
    const stage = {
      gate: 'g', stage: 'phaseX', index: 0, post_completion: false, ran: true, outcome: 'closed',
      attempts: [
        attempt(0, { stage: 'phaseX', key: 'phaseX::0', attempt: 0 }),
        attempt(1, { stage: 'phaseX', key: 'phaseX::null', attempt: null }),
      ],
    }
    const phase = phaseOf(buildRunDetail({ report: { ...REPORT, stages: [stage] } }), 'phaseX')

    expect(phase.attempts).toHaveLength(2)
  })

  it('says "recovered", and names both sides of the transition', () => {
    // The exact sentence a reader sees. "3 gate failures" alone misreads a
    // healthy run as broken; this must carry the 3 -> 0 in one breath.
    expect(phase5a.disposition_label).toBe('recovered on attempt 2 of 2 — 3 gate failures on attempt 1, 0 on attempt 2')
  })

  it('marks the failing attempt as superseded and the final one as the one that stood', () => {
    expect(phase5a.attempts.map((row) => row.standing)).toEqual(['superseded', 'final'])
    expect(phase5a.attempts[0].had_failures).toBe(true)
    expect(phase5a.attempts[1].had_failures).toBe(false)
  })

  it('attaches each attempt\'s own errors and gate failures to that attempt', () => {
    expect(phase5a.attempts[0].failures).toHaveLength(1)
    expect(phase5a.attempts[0].gate_failures).toHaveLength(2)
    expect(phase5a.attempts[1].failures).toEqual([])
    expect(phase5a.attempts[1].gate_failures).toEqual([])
  })

  it('counts the phase\'s outstanding completeness violations as zero — nothing is still wrong here', () => {
    expect(phase5a.outstanding_count).toBe(0)
  })

  it('does NOT call a single-attempt phase "recovered" — it only closed after recording errors', () => {
    // phase7 closed on its only attempt with 2 errors recorded against it. There
    // is no fail -> pass transition to point at, so claiming recovery would be
    // inventing evidence.
    const phase7 = phaseOf(detail, 'phase7')
    expect(phase7.disposition).toBe('closed_with_recorded_errors')
    expect(phase7.recovery).toBeNull()
    expect(phase7.disposition_label).toBe('closed, with 2 errors recorded during its single attempt')
  })

  it('keeps a phase\'s outstanding completeness violations apart from its closed outcome', () => {
    const phase7 = phaseOf(detail, 'phase7')
    expect(phase7.is_failure).toBe(false)
    expect(phase7.outstanding_count).toBe(2)
    expect(phase7.outstanding[0].type).toBe('missing_declared_artifact')
  })

  it('calls a clean phase clean, with no error decoration at all', () => {
    const phase0 = phaseOf(detail, 'phase0')
    expect(phase0.disposition).toBe('closed_clean')
    expect(phase0.disposition_label).toBe('closed')
    expect(phase0.recovery).toBeNull()
  })

  it('still calls a genuinely failed phase failed', () => {
    const phase8 = phaseOf(detail, 'phase8')
    expect(phase8.disposition).toBe('failed')
    expect(phase8.is_failure).toBe(true)
  })
})

// Stage 2 of the BCIN-8194 annotation plan, and the operator's third P0 item:
// "we have 1 error, should surface it".
//
// A phase-0 preflight that cannot reach Jira for want of credentials now writes
// a step with status "failed". Before this, `errors_recorded` counted ONLY
// `errors.failed_stages` — records of kind "stage" with lifecycle "fail" — so a
// failed step moved the disposition off `closed_clean` and then vanished from
// every number a reader actually looks at: the amber "N recorded" chip read
// zero, the "errors" filter did not match the phase, and the disposition label
// said "closed, with 0 errors recorded", which is a sentence that refutes
// itself.
//
// A failed STAGE and a failed STEP are different records and never the same
// event, so summing them cannot double-count.
describe('buildRunDetail — a failed STEP is a recorded error, not a rounding error', () => {
  const stageWith = (over) => ({
    gate: 'phase_0_runtime_setup', stage: 'phase0', index: 0, post_completion: false, ran: true, outcome: 'closed',
    attempts: [attempt(1, { stage: 'phase0', key: 'phase0::1', ...over })],
  })
  const phase0Of = (stage) => phaseOf(buildRunDetail({ report: { ...REPORT, stages: [stage] } }), 'phase0')

  it('counts a failed step in errors_recorded, so the chip and the filter can see it', () => {
    const phase = phase0Of(stageWith({ steps: { ok: 1, failed: 1, skipped: 1 } }))
    expect(phase.totals.steps_failed).toBe(1)
    expect(phase.totals.errors_recorded).toBe(1)
  })

  it('says how many errors it actually recorded — never "with 0 errors recorded"', () => {
    const phase = phase0Of(stageWith({ steps: { ok: 1, failed: 1, skipped: 1 } }))
    expect(phase.disposition).toBe('closed_with_recorded_errors')
    expect(phase.disposition_label).toBe('closed, with 1 error recorded during its single attempt')
  })

  it('sums the two sources rather than picking one — 2 failed steps and 1 failed stage is 3', () => {
    const detail = buildRunDetail({
      report: {
        ...REPORT,
        stages: [stageWith({ steps: { ok: 0, failed: 2, skipped: 0 } })],
        errors: {
          failed_stages: [{ stage: 'phase0', attempt: 1, key: 'phase0::1', ts: null, error: 'Error: boom' }],
          gate_failures: [],
          steps_by_path: [],
        },
      },
    })
    expect(phaseOf(detail, 'phase0').totals.errors_recorded).toBe(3)
  })

  it('a phase with only skipped steps records no errors — absence is still not a defect', () => {
    const phase = phase0Of(stageWith({ steps: { ok: 1, failed: 0, skipped: 3 } }))
    expect(phase.totals.errors_recorded).toBe(0)
    expect(phase.disposition).toBe('closed_clean')
  })

  it('rolls the step failures into the run headline too', () => {
    const detail = buildRunDetail({ report: { ...REPORT, stages: [stageWith({ steps: { ok: 0, failed: 2, skipped: 0 } })] } })
    expect(detail.headline.errors_recorded).toBe(2)
    expect(detail.headline.phases_with_recorded_errors).toBe(1)
  })
})

describe('buildRunDetail — per-phase inputs, outputs and LLM calls', () => {
  const detail = buildRunDetail({ report: REPORT, phaseNotes: PHASE_NOTES })

  it('joins artifacts to phases through touched_by, splitting in from out', () => {
    expect(phaseOf(detail, 'phase0').artifacts.out.map((row) => row.name)).toEqual(['artifact_lookup.md'])
    expect(phaseOf(detail, 'phase5a').artifacts.in.map((row) => row.name)).toEqual(['artifact_lookup.md'])
    expect(phaseOf(detail, 'phase5a').artifacts.out).toEqual([])
  })

  it('flags a declared output that is not on disk', () => {
    const produced = phaseOf(detail, 'phase7').artifacts.out[0]
    expect(produced.name).toBe('qa_plan_final.md')
    expect(produced.missing).toBe(true)
  })

  it('attributes each LLM call to its phase and attempt without inventing a token count', () => {
    const calls = phaseOf(detail, 'phase5a').llm_calls
    expect(calls).toHaveLength(2)
    expect(calls[0].tokens_total).toBe(30)
    expect(calls[0].model_source).toBe('dispatch_receipt')
    expect(calls[0].runtime).toBeNull()
    expect(calls[0].receipt_required).toBeNull()
    expect(calls[0].receipt_status).toBeNull()
    // An unmeasurable field is not zero. It is unmeasured, and it says why.
    expect(calls[1].tokens_total).toBeNull()
    expect(calls[1].tokens_reason).toBe('not observed')
  })

  it('carries wiki retrieval explanations to the Phase 0 dashboard view', () => {
    const wiki = {
      query_sources: [{ source: 'jira_summary', text: 'snapshot email notification' }],
      decisions: [{ slug: 'history-list', disposition: 'selected', score: 12 }],
    }
    const view = buildRunDetail({ report: { ...REPORT, run: { ...REPORT.run, wiki_retrieval: wiki } } })
    expect(view.run.wiki_retrieval).toEqual(wiki)
  })

  it('carries structured wiki generation metadata without article body bytes', () => {
    const wiki = {
      status: 'compiled',
      reason: null,
      error: null,
      article_title: 'Library SQL View Save Plan Recovery',
      article_sha256: '87645208023b517cf049c5e6ea5a1201f41718d91fab91aaff55c147986a8a12',
      article_snapshot_path: 'context/wiki_article_BCIN-9122.md',
      canonical_article_path: '/repo/knowledge/operational/library-sql-view-save-plan-recovery-BCIN-9122.md',
      recovered_from_legacy_pending: true,
      article_body: '# SECRET ARTICLE BODY\n',
    }
    const view = buildRunDetail({ report: { ...REPORT, run: { ...REPORT.run, wiki_generation: wiki } } })
    expect(view.run.wiki_generation).toMatchObject({
      status: 'compiled',
      article_title: wiki.article_title,
      article_sha256: wiki.article_sha256,
      article_snapshot_path: wiki.article_snapshot_path,
      canonical_article_path: wiki.canonical_article_path,
      recovered_from_legacy_pending: true,
    })
    expect(view.run.wiki_generation).not.toHaveProperty('article_body')
    expect(JSON.stringify(view.run.wiki_generation)).not.toContain('SECRET ARTICLE BODY')
  })

  it('keeps only a run-relative snapshot path openable for the browser', () => {
    const view = buildRunDetail({
      report: {
        ...REPORT,
        run: {
          ...REPORT.run,
          wiki_generation: {
            status: 'compiled',
            article_snapshot_path: '../knowledge/operational/escape.md',
            canonical_article_path: '/repo/knowledge/operational/escape.md',
          },
        },
      },
    })
    expect(view.run.wiki_generation.article_snapshot_path).toBeNull()
    expect(view.run.wiki_generation.canonical_article_path).toBe('/repo/knowledge/operational/escape.md')
  })

  it('clones skipped and failed wiki generation without inventing a snapshot', () => {
    const skipped = buildRunDetail({
      report: {
        ...REPORT,
        run: { ...REPORT.run, wiki_generation: { status: 'skipped', reason: 'no-files-collected' } },
      },
    })
    const failed = buildRunDetail({
      report: {
        ...REPORT,
        run: {
          ...REPORT.run,
          wiki_generation: {
            status: 'failed',
            reason: 'retry: run phase7 again',
            error: 'compile refused: missing frontmatter',
          },
        },
      },
    })
    expect(skipped.run.wiki_generation).toMatchObject({ status: 'skipped', reason: 'no-files-collected' })
    expect(failed.run.wiki_generation).toMatchObject({
      status: 'failed',
      reason: 'retry: run phase7 again',
      error: 'compile refused: missing frontmatter',
    })
    expect(failed.run.wiki_generation.article_snapshot_path).toBeNull()
  })

  it('leaves wiki generation absent when the report has none', () => {
    expect(buildRunDetail({ report: REPORT }).run.wiki_generation).toBeNull()
  })

  it('carries the skipped steps onto the phase that skipped them', () => {
    const steps = phaseOf(detail, 'phase0').steps
    expect(steps.map((row) => row.step)).toEqual(['confluence_page_title', 'jira_feature_summary'])
    expect(steps[0].sample_reason).toMatch(/confluence credentials absent/)
  })
})

// Production mutations these tests catch:
//   * folding attempt.duration_ms values (or dropping incomplete attempts)
//     instead of measuring the complete phase interval;
//   * coercing a missing token component to zero, which turns a lower bound
//     into a false exact total;
//   * adding cache usage into the input + output total.
describe('buildRunDetail — phase wall time and token completeness', () => {
  const stageFrom = (attempts) => ({
    gate: 'phase_0_runtime_setup', stage: 'phase0', index: 0, post_completion: false,
    ran: attempts.length > 0, outcome: attempts.length > 0 ? 'closed' : 'not_run', attempts,
  })
  const detailFrom = ({ attempts, calls = [] }) => buildRunDetail({
    report: {
      ...REPORT,
      stages: [stageFrom(attempts)],
      artifacts: [],
      llm_calls: calls,
      errors: { failed_stages: [], gate_failures: [], steps_by_path: [] },
      completeness: { verdict: 'pass', evaluated: true, reason: null, violations: [] },
    },
  })
  const phaseFrom = (input) => phaseOf(detailFrom(input), 'phase0')
  const accountingAttempt = (number, overrides = {}) => attempt(number, {
    stage: 'phase0', key: `phase0::${number}`,
    opened_at: `2026-08-03T0${number}:00:00.000Z`,
    ended_at: `2026-08-03T0${number}:30:00.000Z`,
    ...overrides,
  })

  it('measures earliest open to latest close rather than summing attempt durations', () => {
    const phase = phaseFrom({ attempts: [
      accountingAttempt(1, {
        opened_at: '2026-08-03T09:00:00.000Z', ended_at: '2026-08-03T09:10:00.000Z', duration_ms: 600_000,
      }),
      accountingAttempt(2, {
        opened_at: '2026-08-03T12:30:00.000Z', ended_at: '2026-08-03T13:00:00.000Z', duration_ms: 1_800_000,
      }),
    ] })

    expect(phase.wall_time_ms).toBe(14_400_000)
    expect(phase.wall_time_ms).not.toBe(2_400_000)
    expect(phase.wall_time_reason).toBeNull()
    expect(phase.wall_time_affected_attempt_ids).toEqual([])
  })

  it.each([
    ['missing open', [accountingAttempt(1, { opened_at: null })], ['phase0::1']],
    ['missing close', [accountingAttempt(1, { ended_at: null })], ['phase0::1']],
    ['malformed timestamp', [accountingAttempt(1, { opened_at: 'not-a-timestamp' })], ['phase0::1']],
    ['negative timestamp', [accountingAttempt(1, {
      opened_at: '1969-12-31T23:59:59.999Z', ended_at: '1970-01-01T00:00:00.000Z',
    })], ['phase0::1']],
    ['close before open', [accountingAttempt(1, {
      opened_at: '2026-08-03T03:00:00.000Z', ended_at: '2026-08-03T02:59:59.999Z',
    })], ['phase0::1']],
    ['mixed complete and incomplete attempts', [
      accountingAttempt(1), accountingAttempt(2, { ended_at: null }),
    ], ['phase0::2']],
    ['an open attempt', [accountingAttempt(1, { outcome: 'open', ended_at: null, duration_ms: null })], ['phase0::1']],
    ['an open attempt with contradictory close data', [accountingAttempt(1, { outcome: 'open' })], ['phase0::1']],
  ])('makes the whole phase unmeasured for %s', (_name, attempts, affected) => {
    const phase = phaseFrom({ attempts })

    expect(phase.wall_time_ms).toBeNull()
    expect(phase.wall_time_reason).toEqual(expect.any(String))
    expect(phase.wall_time_affected_attempt_ids).toEqual(affected)
  })

  it.each(['open', 'paused'])('names %s state invalidity in the wall-time reason', (outcome) => {
    const phase = phaseFrom({ attempts: [accountingAttempt(1, { outcome })] })

    expect(phase.wall_time_reason).toContain(`phase0::1 is ${outcome}`)
  })

  it('treats zero attempts as an exact zero wall interval', () => {
    const phase = phaseFrom({ attempts: [] })

    expect(phase.wall_time_ms).toBe(0)
    expect(phase.wall_time_reason).toBeNull()
    expect(phase.wall_time_affected_attempt_ids).toEqual([])
  })

  it('uses exact zero token components only when the phase made no agent calls', () => {
    const phase = phaseFrom({ attempts: [], calls: [] })

    expect(phase).toMatchObject({
      tokens_input: 0,
      tokens_output: 0,
      tokens_total: 0,
      tokens_cache_read: 0,
      tokens_cache_creation: 0,
      fully_measured_call_count: 0,
      partially_measured_call_count: 0,
      unmeasured_call_count: 0,
      unmeasured_call_ids: [],
    })
  })

  it('derives input + output total from components instead of trusting a conflicting stored total', () => {
    const call = {
      stage: 'phase0', attempt: 1, call_id: 'conflicting-total', lifecycle: 'completed', agent_name: 'qa-agent',
      model: { value: 'gpt-5.6-terra', measurable: true, reason: null }, model_source: 'dispatch_receipt',
      tokens: {
        value: { input: 2, output: 3, total: 999, cache_read: 40, cache_creation: 50 },
        measurable: true, reason: null,
      },
      token_source: 'cost', duration_ms: 100,
      output_path: null, prompt_path: null, manifest_path: null,
    }
    const phase = phaseFrom({ attempts: [accountingAttempt(1)], calls: [call] })

    expect(phase.llm_calls[0]).toMatchObject({
      tokens_input: 2, tokens_output: 3, tokens_total: 5,
      tokens_cache_read: 40, tokens_cache_creation: 50,
    })
    expect(phase.tokens_total).toBe(5)
  })

  it('keeps component-partial calls partial and excludes cache usage from totals', () => {
    const usage = (callId, value, reason = null) => ({
      stage: 'phase0', attempt: 1, call_id: callId, lifecycle: 'completed', agent_name: 'qa-agent',
      model: { value: 'gpt-5.6-terra', measurable: true, reason: null }, model_source: 'dispatch_receipt',
      tokens: { value, measurable: true, reason }, token_source: 'cost', duration_ms: 100,
      output_path: null, prompt_path: null, manifest_path: null,
    })
    const calls = [
      usage('both', { input: 10, output: 20, cache_read: 7, cache_creation: 3 }),
      usage('input-only', { input: 5, cache_read: 1, cache_creation: 2 }, 'output tokens were not observed'),
      usage('output-only', { output: 8, cache_read: 4, cache_creation: 6 }, 'input tokens were not observed'),
      usage('neither', { cache_read: 9, cache_creation: 10 }, 'input and output tokens were not observed'),
    ]
    const phase = phaseFrom({
      attempts: [accountingAttempt(1, { llm_calls: { total: 4, without_output: 0 } })], calls,
    })
    const byId = Object.fromEntries(phase.llm_calls.map((call) => [call.call_id, call]))

    expect(byId.both).toMatchObject({
      tokens_input: 10, tokens_output: 20, tokens_total: 30,
      tokens_cache_read: 7, tokens_cache_creation: 3,
    })
    expect(byId['input-only']).toMatchObject({
      tokens_input: 5, tokens_output: null, tokens_total: null,
      tokens_cache_read: 1, tokens_cache_creation: 2,
      tokens_reason: 'output tokens were not observed',
    })
    expect(byId['output-only']).toMatchObject({
      tokens_input: null, tokens_output: 8, tokens_total: null,
      tokens_cache_read: 4, tokens_cache_creation: 6,
    })
    expect(byId.neither).toMatchObject({ tokens_input: null, tokens_output: null, tokens_total: null })

    expect(phase).toMatchObject({
      tokens_input: 15,
      tokens_output: 28,
      tokens_total: 43,
      tokens_cache_read: 21,
      tokens_cache_creation: 21,
      fully_measured_call_count: 1,
      partially_measured_call_count: 2,
      unmeasured_call_count: 3,
      unmeasured_call_ids: ['input-only', 'output-only', 'neither'],
    })
    expect(phase.tokens_total).not.toBe(85)
  })
})

describe('buildRunDetail — explanatory workflow state', () => {
  const stateful = (run = {}) => buildRunDetail({ report: { ...REPORT, run: { ...REPORT.run, ...run } } })

  it('distinguishes a fired provisional decision from the mere presence of its enabling flag', () => {
    const enabledOnly = stateful({
      provenance: { ...REPORT.run.provenance, flags: ['--allow-provisional-ux'] },
      provisional: { fired: false, markers: [] },
    })
    const fired = stateful({
      provenance: { ...REPORT.run.provenance, flags: ['--allow-provisional-ux'] },
      provisional: { fired: true, markers: [{ kind: 'figma-pending', created_at: '2026-07-28T04:00:00.000Z' }] },
    })

    expect(enabledOnly.run.flags).toContain('--allow-provisional-ux')
    expect(enabledOnly.run.provisional.fired).toBe(false)
    expect(fired.run.provisional).toMatchObject({ fired: true, markers: [{ kind: 'figma-pending' }] })
  })

  it('carries only the already-redacted flag values prepared by the report boundary', () => {
    const detail = stateful({
      flag_values: [
        { flag: '--as-of', value: '2026-07-19' },
        { flag: '--exclude-defects', value: true },
        { flag: '--figma-url', value: '[redacted]' },
      ],
    })

    expect(detail.run.flag_values).toEqual([
      { flag: '--as-of', value: '2026-07-19' },
      { flag: '--exclude-defects', value: true },
      { flag: '--figma-url', value: '[redacted]' },
    ])
  })

  it('exposes the compression diagnostic that explains the priority budget result', () => {
    const diagnostic = { candidate_count: 122, compressed_count: 119, band: 'pass', budget: 147, formula: 'f = ledgerRows + spineDimensionValues' }
    expect(stateful({ priority_budget_diagnostic: diagnostic }).run.priority_budget_diagnostic).toEqual(diagnostic)
  })

  it('keeps Phase 6 advisories beside a passing run instead of hiding them', () => {
    const advisories = [{ phaseId: 'phase6', validator: 'journey-type', message: 'manual evidence remains', ts: '2026-07-28T11:00:00.000Z' }]
    expect(stateful({ advisories }).run.advisories).toEqual(advisories)
  })

  it('uses the reducer\'s terminal-trace phase instead of a stale task phase', () => {
    const phaseState = {
      task_current_phase: 'phase_6_quality_refactor',
      effective_phase: 'phase7',
      source: 'terminal_trace',
      terminal_trace: { stage: 'phase7', attempt: 1, lifecycle: 'fail', ts: '2026-07-28T11:45:04.922Z', error: 'phase-7 refuses promotion' },
    }
    expect(stateful({ phase_state: phaseState }).run.phase_state).toEqual(phaseState)
  })
})

// The artifact ledger is built from `io` records alone, so it can only ever
// show what a phase DECLARED. On BCIN-8194's pilot that is 26 files against 190
// on disk: every spawn manifest, every `*.prompt.txt`, drafts/, eval/, logs/
// and the .bak files were invisible in a tool whose job is to make a run
// legible. The scan is passed IN as data — this module is pinned pure, so the
// walk cannot live here.
describe('buildRunDetail — every artifact, labelled by how it is known', () => {
  const RUN = '/main/output/qa-plan-orchestrator/BCIN-8194/runs/r1'
  // `/main/p.txt` is the prompt_path the fixture's phase5a::1 llm record already
  // carries, so it is on disk and named by the trace — just never by an io row.
  const scanned = {
    files: [
      { path: `${RUN}/context/artifact_lookup.md`, rel_path: 'context/artifact_lookup.md', bytes: 4699, mtime: '2026-07-28T03:57:09.900Z' },
      { path: '/main/p.txt', rel_path: 'p.txt', bytes: 120, mtime: '2026-07-28T06:00:00.000Z' },
      { path: `${RUN}/.orch-phase5a-manifest.json`, rel_path: '.orch-phase5a-manifest.json', bytes: 900, mtime: '2026-07-28T06:00:00.000Z' },
      { path: `${RUN}/logs/phase5a-r1.log`, rel_path: 'logs/phase5a-r1.log', bytes: 42, mtime: '2026-07-28T06:10:00.000Z' },
    ],
    errors: [],
    truncated: null,
  }
  const detail = buildRunDetail({ report: REPORT, scanned })
  const at = (relPath) => detail.artifacts.find((row) => row.rel_path === relPath)

  it('lists files nothing in the trace ever named', () => {
    expect(at('logs/phase5a-r1.log')).toBeTruthy()
    expect(at('logs/phase5a-r1.log').origin).toBe('undeclared')
  })

  it('labels a declared artifact as declared and keeps its recorded sha', () => {
    expect(at('context/artifact_lookup.md')).toMatchObject({ origin: 'declared', sha256: 'aaa' })
  })

  // An agent prompt is an INPUT to the phase that dispatched it, and the llm
  // record has carried its path all along — the panel just never showed it.
  it('labels a path only an llm record names as referenced, not undeclared', () => {
    expect(at('p.txt').origin).toBe('referenced')
  })

  it('attributes a scanned file to the phase whose llm record names it', () => {
    expect(at('p.txt').touched_by.map((touch) => touch.key)).toContain('phase5a::1')
  })

  it('carries the on-disk size and mtime for a file the trace never sized', () => {
    expect(at('logs/phase5a-r1.log')).toMatchObject({ bytes: 42, mtime: '2026-07-28T06:10:00.000Z' })
  })

  // A declared output that never landed is the completeness gate's whole
  // subject. It has no scan row by definition, and dropping it because the walk
  // did not find it would delete the finding.
  it('keeps a declared artifact that is NOT on disk, and still says it is missing', () => {
    const missing = detail.artifacts.find((row) => row.name === 'qa_plan_final.md')
    expect(missing).toMatchObject({ missing: true, on_disk: false, origin: 'declared' })
  })

  it('marks a declared artifact the walk did find as on disk', () => {
    expect(at('context/artifact_lookup.md').on_disk).toBe(true)
  })

  it('renders an intentionally rejected source as relocated instead of missing required', () => {
    const path = `${RUN}/context/review_delta_BCIN-8194_phase5a_r1.md`
    const relocatedTo = `${path}.rejected-20260804_160841Z`
    const projected = buildRunDetail({
      report: {
        ...REPORT,
        artifacts: [...REPORT.artifacts, {
          path,
          declared: true,
          present: false,
          relocated_to: relocatedTo,
          relocation_present: true,
          missing: false,
          bytes: 12,
          sha256: null,
          directions: ['out'],
          touched_by: [{ key: 'phase5a::1', direction: 'out', ts: '2026-08-04T16:08:41.000Z' }],
        }, {
          path: relocatedTo,
          declared: false,
          present: true,
          relocated_to: null,
          relocation_present: false,
          missing: false,
          bytes: 12,
          sha256: null,
          directions: ['out'],
          touched_by: [{ key: 'phase5a::1', direction: 'out', ts: '2026-08-04T16:08:41.000Z' }],
        }],
      },
      scanned: {
        files: [{ path: relocatedTo, rel_path: relocatedTo.slice(RUN.length + 1), bytes: 12, mtime: '2026-08-04T16:08:41.000Z' }],
        errors: [],
        truncated: null,
      },
    })
    const source = projected.artifacts.find((row) => row.path === path)
    const phaseOutput = phaseOf(projected, 'phase5a').artifacts.out.find((row) => row.path === path)

    expect(source).toMatchObject({ artifact_state: 'relocated', relocated_to: relocatedTo, missing: false })
    expect(phaseOutput).toMatchObject({ artifact_state: 'relocated', relocated_to: relocatedTo, missing: false })
  })

  it('invalidates relocation, metric, and completeness when a complete scan cannot find the traced destination', () => {
    const path = `${RUN}/context/review_delta_BCIN-8194_phase5a_r1.md`
    const relocatedTo = `${path}.rejected-deleted`
    const projected = buildRunDetail({
      report: {
        ...REPORT,
        metrics: { ...REPORT.metrics, artifacts_missing: { value: 0, measurable: true, reason: null } },
        completeness: { verdict: 'pass', evaluated: true, reason: null, violations: [] },
        artifacts: [...REPORT.artifacts.filter((row) => row.path !== `${RUN}/qa_plan_final.md`), {
          path, declared: true, present: false, relocated_to: relocatedTo, relocation_present: true,
          missing: false, state_key: 'phase5a::1', bytes: null, sha256: null, directions: ['out'],
          touched_by: [{ key: 'phase5a::1', direction: 'out', ts: '2026-08-04T16:08:41.000Z' }],
        }, {
          path: relocatedTo, declared: false, present: true, relocated_to: null, relocation_present: false,
          missing: false, bytes: 12, sha256: null, directions: ['out'],
          touched_by: [{ key: 'phase5a::1', direction: 'out', ts: '2026-08-04T16:08:41.000Z' }],
        }],
      },
      scanned: {
        files: REPORT.artifacts.filter((row) => row.present === true).map((row) => ({
          path: row.path,
          rel_path: row.path.slice(RUN.length + 1),
          bytes: row.bytes ?? 0,
          mtime: '2026-08-05T01:00:00.000Z',
        })),
        errors: [],
        truncated: null,
      },
    })

    expect(projected.artifacts.find((row) => row.path === path)).toMatchObject({
      artifact_state: 'missing_required', relocation_present: false, missing: true,
    })
    expect(projected.metrics.find((row) => row.id === 'artifacts_missing')).toMatchObject({ value: 1, measurable: true })
    expect(projected.completeness).toMatchObject({ verdict: 'fail', evaluated: true })
    expect(projected.completeness.violations.map((row) => row.type)).toContain('missing_declared_artifact')
    expect(projected.headline.gate_verdict).toBe('fail')
    // The archived attempt already recorded two other missing outputs; the
    // complete scan contributes exactly this newly deleted relocation target.
    expect(phaseOf(projected, 'phase5a').attempts[0].artifact_counts.missing_out).toBe(3)
    expect(phaseOf(projected, 'phase5a').outstanding_count).toBe(1)
  })

  it('projects a disk-scan loss only onto the attempt that made the latest output-state observation', () => {
    const path = `${RUN}/context/shared-round-output.md`
    const stage = {
      ...REPORT.stages.find((row) => row.stage === 'phase5a'),
      attempts: [
        attempt(1, { key: 'phase5a::1', artifacts: { declared_in: 0, declared_out: 1, missing_out: 0 } }),
        attempt(2, { key: 'phase5a::2', artifacts: { declared_in: 0, declared_out: 1, missing_out: 1 } }),
      ],
    }
    const projected = buildRunDetail({
      report: {
        ...REPORT,
        stages: [stage],
        completeness: { verdict: 'fail', evaluated: true, reason: null, violations: [] },
        artifacts: [{
          path, declared: true, present: false, missing: true, state_key: 'phase5a::2',
          bytes: null, sha256: null, directions: ['out'],
          touched_by: [
            { key: 'phase5a::1', direction: 'out', ts: '2026-08-04T16:08:41.000Z' },
            { key: 'phase5a::2', direction: 'out', ts: '2026-08-05T01:00:00.000Z' },
          ],
        }],
      },
      scanned: { files: [], errors: [], truncated: null },
    })

    expect(phaseOf(projected, 'phase5a').attempts.map((row) => row.artifact_counts.missing_out)).toEqual([0, 1])
    expect(projected.completeness.violations[0]).toMatchObject({ stage: 'phase5a', attempt: 2 })
    expect(projected.completeness.violations[0].detail).toContain('phase5a::2 declared the output')
  })

  it('lets a complete disk scan supersede stale relocation state after canonical recreation', () => {
    const path = `${RUN}/context/review_delta_BCIN-8194_phase5a_r1.md`
    const projected = buildRunDetail({
      report: {
        ...REPORT,
        artifacts: [...REPORT.artifacts, {
          path,
          declared: true,
          present: false,
          relocated_to: `${path}.rejected-ts`,
          relocation_present: true,
          missing: false,
          bytes: null,
          sha256: null,
          directions: ['out'],
          touched_by: [{ key: 'phase5a::1', direction: 'out', ts: '2026-08-04T16:08:41.000Z' }],
        }],
      },
      scanned: {
        files: [{ path, rel_path: 'context/review_delta_BCIN-8194_phase5a_r1.md', bytes: 9, mtime: '2026-08-05T01:00:00.000Z' }],
        errors: [],
        truncated: null,
      },
    })

    expect(projected.artifacts.find((row) => row.path === path)).toMatchObject({
      present: true,
      on_disk: true,
      artifact_state: 'present',
      relocated_to: null,
      relocation_present: false,
      missing: false,
    })
  })

  it('counts each origin so the panel can say what it is showing', () => {
    expect(detail.artifact_totals).toMatchObject({ declared: 2, referenced: 1, undeclared: 2, on_disk: 4, total: 5 })
  })

  it('projects producer-owned historical files onto the owner final attempt', () => {
    const path = `${RUN}/context/phase5a_round_feedback.md`
    const projected = buildRunDetail({
      report: REPORT,
      scanned: {
        files: [{
          path,
          rel_path: 'context/phase5a_round_feedback.md',
          bytes: 42,
          mtime: '2026-07-28T06:10:00.000Z',
          ownership: { owner: 'phase5a', role: 'diagnostic', source: 'producer_contract', reason: 'phase5a feedback' },
        }],
        errors: [],
        truncated: null,
      },
    })
    const artifact = projected.artifacts.find((row) => row.path === path)
    const phaseOutput = phaseOf(projected, 'phase5a').artifacts.out.find((row) => row.path === path)

    expect(artifact).toMatchObject({
      origin: 'producer-attributed',
      ownership_source: 'producer_contract',
      ownership_role: 'diagnostic',
    })
    expect(artifact.touched_by).toEqual([expect.objectContaining({ key: 'phase5a::2', direction: 'out' })])
    expect(phaseOutput).toMatchObject({ path, direction: 'out', present: true })
  })

  it('keeps run-system files visible without turning them into phase output', () => {
    const path = `${RUN}/trace.jsonl`
    const projected = buildRunDetail({
      report: REPORT,
      scanned: {
        files: [{
          path,
          rel_path: 'trace.jsonl',
          bytes: 42,
          mtime: '2026-07-28T06:10:00.000Z',
          ownership: { owner: null, role: 'run_system', source: 'producer_contract', reason: 'run-system metadata' },
        }],
        errors: [],
        truncated: null,
      },
    })
    const artifact = projected.artifacts.find((row) => row.path === path)

    expect(artifact).toMatchObject({ origin: 'run-system', ownership_role: 'run_system' })
    expect(projected.phases.flatMap((phase) => phase.artifacts.out).map((row) => row.path)).not.toContain(path)
  })

  it('does not override real trace ownership with historical producer projection', () => {
    const file = {
      path: '/main/p.txt',
      rel_path: 'p.txt',
      bytes: 120,
      mtime: '2026-07-28T06:00:00.000Z',
      ownership: { owner: 'phase7', role: 'material', source: 'producer_contract', reason: 'wrong compatibility owner' },
    }
    const projected = buildRunDetail({ report: REPORT, scanned: { files: [file], errors: [], truncated: null } })
    const artifact = projected.artifacts.find((row) => row.path === file.path)

    expect(artifact.origin).toBe('referenced')
    expect(artifact.touched_by.map((touch) => touch.key)).toContain('phase5a::1')
  })

  it('keeps a real LLM reference and also attaches the distinct producer touch', () => {
    const file = {
      path: '/main/p.txt',
      rel_path: 'p.txt',
      bytes: 120,
      mtime: '2026-07-28T06:00:00.000Z',
      ownership: {
        owner: 'phase7', direction: 'out', role: 'material', source: 'producer_contract', reason: 'phase7 product',
      },
    }
    const projected = buildRunDetail({ report: REPORT, scanned: { files: [file], errors: [], truncated: null } })
    const artifact = projected.artifacts.find((row) => row.path === file.path)

    expect(artifact.origin).toBe('referenced')
    expect(artifact.touched_by).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'phase5a::1', direction: 'in' }),
      expect.objectContaining({ key: 'phase7::1', direction: 'out' }),
    ]))
    const phase7Output = phaseOf(projected, 'phase7').artifacts.out.find((row) => row.path === file.path)
    expect(phase7Output).toMatchObject({
      origin: 'producer-attributed',
      ownership_source: 'producer_contract',
      via: 'producer_contract_historical_projection',
    })
  })

  it('uses an explicit producer attempt instead of moving round evidence to the final attempt', () => {
    const path = `${RUN}/logs/phase5a-r1.log`
    const projected = buildRunDetail({
      report: REPORT,
      scanned: { files: [{
        path,
        rel_path: 'logs/phase5a-r1.log',
        bytes: 1,
        mtime: '2026-07-28T06:00:00.000Z',
        ownership: {
          owner: 'phase5a', attempt: 1, direction: 'out', role: 'diagnostic', source: 'producer_contract', reason: 'attempt log',
        },
      }], errors: [], truncated: null },
    })
    const artifact = projected.artifacts.find((row) => row.path === path)

    expect(artifact.touched_by).toEqual([expect.objectContaining({ key: 'phase5a::1' })])
  })

  // Without a scan the panel must not silently claim the ledger is everything.
  it('falls back to the ledger alone when no scan was supplied, and says the walk did not run', () => {
    const noScan = buildRunDetail({ report: REPORT })
    expect(noScan.artifacts).toHaveLength(2)
    expect(noScan.artifact_scan.ran).toBe(false)
    expect(noScan.artifact_scan.reason).toMatch(/not walked/i)
  })

  it('carries the walk’s own errors and truncation through, rather than absorbing them', () => {
    const blinded = buildRunDetail({
      report: REPORT,
      scanned: { files: [], errors: [{ dir: `${RUN}/locked`, code: 'EACCES', message: 'permission denied' }], truncated: 'stopped after 5 files — this listing is INCOMPLETE' },
    })
    expect(blinded.artifact_scan.errors).toHaveLength(1)
    expect(blinded.artifact_scan.truncated).toMatch(/INCOMPLETE/)
    expect(blinded.artifact_scan.complete).toBe(false)
  })

  it('is deterministic — two builds of one report render identically', () => {
    expect(JSON.stringify(buildRunDetail({ report: REPORT, scanned })))
      .toBe(JSON.stringify(buildRunDetail({ report: REPORT, scanned })))
  })
})

// "Inputs" used to mean declared FILES, and only the six phases with a
// prerequisite table had any. A phase's inputs are its arguments as much as its
// reads, and the agent prompt — recorded on the llm record since S5 — was
// rendered only under "llm calls", where a reader looking for what the phase
// was given would never think to look.
describe('buildRunDetail — a phase’s inputs include what it was CALLED with', () => {
  const withInvocations = {
    ...REPORT,
    invocations: [
      { key: 'phase5a::1', stage: 'phase5a', attempt: 1, ts: '2026-07-28T06:00:00.000Z', entry: 'runPhase.mjs phase5a', params: { feature_id: 'BCIN-8194', round: 1, drafting_mode: 'exhaustive' }, prompt_paths: [], manifest_path: null },
      { key: 'phase5a::2', stage: 'phase5a', attempt: 2, ts: '2026-07-28T07:00:00.000Z', entry: 'runPhase.mjs phase5a', params: { feature_id: 'BCIN-8194', round: 2, drafting_mode: 'exhaustive' }, prompt_paths: [], manifest_path: null },
    ],
  }
  const detail = buildRunDetail({ report: withInvocations })
  const phase5a = phaseOf(detail, 'phase5a')

  it('carries the entry point and the resolved parameters', () => {
    expect(phase5a.invocation.measurable).toBe(true)
    expect(phase5a.invocation.entry).toBe('runPhase.mjs phase5a')
    expect(phase5a.invocation.params).toContainEqual({ key: 'drafting_mode', value: 'exhaustive' })
  })

  // The same rule the module follows everywhere: a phase's outcome, and so what
  // it finally ran with, is its LAST attempt's.
  it('shows the last attempt’s parameters at phase level', () => {
    expect(phase5a.invocation.params).toContainEqual({ key: 'round', value: '2' })
  })

  it('keeps each attempt’s own parameters, so a resume that changed one is visible', () => {
    expect(phase5a.attempts[0].invocation.params).toContainEqual({ key: 'round', value: '1' })
    expect(phase5a.attempts[1].invocation.params).toContainEqual({ key: 'round', value: '2' })
  })

  // Every run on disk today. An empty parameter table would state as measured
  // fact the very thing nobody measured.
  it('answers not-measurable with a reason for a run that predates capture', () => {
    const old = phaseOf(buildRunDetail({ report: REPORT }), 'phase5a')
    expect(old.invocation.measurable).toBe(false)
    expect(old.invocation.params).toEqual([])
    expect(old.invocation.reason).toMatch(/predates parameter capture/)
  })

  it('answers not-measurable for a phase that never ran, rather than throwing', () => {
    expect(phaseOf(detail, 'phase4c').invocation.measurable).toBe(false)
  })

  // S12 — the two halves are SEPARATE lists, because the page files `prompts`
  // under "inputs" and one row per llm call carried the subagent's OUTPUT path
  // with it. `phase1_github_output.md` and `coverage_spine.json` both rendered
  // as inputs of the phase that WROTE them; two operator annotations against
  // the BCIN-8194 pilot are that one row. The split happens here, not in the
  // page, so `/api` consumers get the same answer the screen does.
  it('files the agent prompt and its manifest as inputs of the dispatching phase', () => {
    expect(phase5a.prompts).toContainEqual({
      attempt: 1, agent_name: 'qa-reviewer', prompt_path: '/main/p.txt', prompt_bytes: null, manifest_path: '/main/m.json',
    })
  })

  it('never files a subagent OUTPUT among the inputs — it is what the phase produced', () => {
    expect(JSON.stringify(phase5a.prompts)).not.toContain('/main/o.md')
    expect(phase5a.prompts.every((row) => !Object.hasOwn(row, 'output_path'))).toBe(true)
  })

  it('files the subagent output as an output of the phase that dispatched it', () => {
    expect(phase5a.agent_outputs).toContainEqual({
      attempt: 1, agent_name: 'qa-reviewer', output_path: '/main/o.md',
    })
  })

  it('never files a prompt among the outputs', () => {
    expect(JSON.stringify(phase5a.agent_outputs)).not.toContain('/main/p.txt')
    expect(JSON.stringify(phase5a.agent_outputs)).not.toContain('/main/m.json')
  })

  // Attempt 2's call carries neither path. It must drop out of BOTH lists
  // rather than appearing as a row with nothing to click.
  it('omits an llm call from both lists when it names no file at all', () => {
    expect(phase5a.prompts.every((row) => row.prompt_path || row.manifest_path)).toBe(true)
    expect(phase5a.agent_outputs.every((row) => row.output_path)).toBe(true)
    expect(phase5a.prompts.some((row) => row.attempt === 2)).toBe(false)
    expect(phase5a.agent_outputs.some((row) => row.attempt === 2)).toBe(false)
  })

  // A one-sided call is the normal shape of a failed dispatch: the prompt was
  // written, the agent never returned. It belongs in `prompts` alone.
  it('keeps a prompt-only call out of the outputs list', () => {
    const oneSided = {
      ...REPORT,
      llm_calls: [{ ...REPORT.llm_calls[0], output_path: null }],
    }
    const phase = phaseOf(buildRunDetail({ report: oneSided }), 'phase5a')
    expect(phase.prompts).toHaveLength(1)
    expect(phase.agent_outputs).toEqual([])
  })
})

describe('buildRunDetail — the run headline', () => {
  const detail = buildRunDetail({ report: REPORT, phaseNotes: PHASE_NOTES })

  it('separates "phases that ended badly" from "errors recorded along the way"', () => {
    expect(detail.headline.phases_total).toBe(5)
    expect(detail.headline.phases_closed).toBe(3)
    expect(detail.headline.phases_not_run).toBe(1)
    expect(detail.headline.phases_failed).toBe(1)
    expect(detail.headline.errors_recorded).toBe(3)
    expect(detail.headline.phases_recovered).toBe(1)
  })

  it('reports the completeness verdict and its violation count as the outstanding tally', () => {
    expect(detail.headline.gate_verdict).toBe('fail')
    expect(detail.headline.outstanding).toBe(2)
  })

  it('never sums recorded errors into the outstanding tally', () => {
    // 3 recorded errors, 2 outstanding violations. A dashboard that printed 5
    // would be inventing a number nothing on disk supports.
    expect(detail.headline.outstanding).not.toBe(detail.headline.errors_recorded + detail.completeness.violations.length)
  })

  it('surfaces provenance and the eligibility-relevant version drift', () => {
    expect(detail.run.fingerprint).toBe('001757df1c13')
    expect(detail.run.version).toBe('0.15.53.0')
    expect(detail.run.version_drifted).toBe(true)
  })

  it('lists metrics with their measurability, never collapsing unmeasurable to zero', () => {
    const stopReason = detail.metrics.find((row) => row.id === 'stop_reason')
    expect(stopReason.measurable).toBe(false)
    expect(stopReason.value).toBeNull()
    expect(stopReason.reason).toMatch(/outside this process/)
    expect(detail.headline.metrics_unmeasurable).toBe(1)
  })

  it('renders a half-written run rather than throwing on missing sections', () => {
    const partial = buildRunDetail({ report: { run: { skill: 's', feature: 'f', run_id: 'r' } } })
    expect(partial.phases).toEqual([])
    expect(partial.headline.gate_verdict).toBe('not_yet_evaluated')
    expect(partial.headline.outstanding).toBe(0)
  })

  it('counts a HALF-WRITTEN attempt as zero, never as NaN', () => {
    // A run being read while it is written is the normal case here, so a
    // partially-shaped `{ok: 2}` is the expected input. NaN survives
    // JSON.stringify as `null` and renders as an em dash — a count that silently
    // becomes "unknown" is exactly the collapse this layer refuses elsewhere.
    const stage = {
      gate: 'g', stage: 'phaseY', index: 0, post_completion: false, ran: true, outcome: 'closed',
      attempts: [{ attempt: 1, key: 'phaseY::1', outcome: 'closed', traced: true, steps: { ok: 2 }, gates: { pass: 3 } }],
    }
    const phase = phaseOf(buildRunDetail({ report: { ...REPORT, stages: [stage] } }), 'phaseY')
    expect(phase.totals.steps_failed).toBe(0)
    expect(phase.totals.gates_fail).toBe(0)
    expect(phase.totals.steps_ok).toBe(2)
    expect(phase.totals.gates_pass).toBe(3)
    expect(Number.isNaN(phase.totals.duration_ms)).toBe(false)
    expect(JSON.stringify(phase.totals)).not.toContain('null')
  })

  it('copies lifecycle_source onto the attempt row so /api/run can expose it', () => {
    const stage = {
      gate: 'g', stage: 'phase6', index: 0, post_completion: false, ran: true, outcome: 'closed',
      attempts: [attempt(1, { stage: 'phase6', key: 'phase6::1', lifecycle_source: 'trace', timing_source: 'trace' })],
    }
    const phase = phaseOf(buildRunDetail({ report: { ...REPORT, stages: [stage] } }), 'phase6')
    expect(phase.attempts[0].lifecycle_source).toBe('trace')
    expect(phase.attempts[0].timing_source).toBe('trace')
  })

  it('reports trace health in the headline, so a truncated trace cannot read as a clean run', () => {
    expect(detail.headline.trace_trustworthy).toBe(true)

    const flag = { count: 2, first_failed_at: 'a', last_failed_at: 'b', last_reason: 'ENOSPC' }
    const damaged = buildRunDetail({
      report: { ...REPORT, trace_health: { lines_total: 300, unparsable_lines: 4, write_failures: [flag] } },
    })
    expect(damaged.headline.trace_trustworthy).toBe(false)
    expect(damaged.headline.trace_unparsable_lines).toBe(4)
    expect(damaged.headline.trace_write_failures).toBe(1)
  })

  it('keeps a bare write-failure object as one record rather than dropping it', () => {
    // stickyFlag.mjs writes ONE OBJECT, not an array. A reader that only accepts
    // an array reports "no write failures" on a run that lost trace lines — the
    // exact silence this whole subsystem exists to remove.
    const flag = { count: 1, last_reason: 'ENOSPC' }
    const damaged = buildRunDetail({ report: { ...REPORT, trace_health: { write_failures: flag } } })
    expect(damaged.trace_health.write_failures).toEqual([flag])
    expect(damaged.headline.trace_trustworthy).toBe(false)
  })

  it('treats an absent trace_health section as untrustworthy-unknown zeros, not as health', () => {
    const none = buildRunDetail({ report: { ...REPORT, trace_health: undefined } })
    expect(none.trace_health).toEqual({ lines_total: 0, unparsable_lines: 0, write_failures: [] })
    expect(none.headline.trace_trustworthy).toBe(true)
  })

  it('returns null for no report at all, so the caller sends a 404 rather than an empty page', () => {
    expect(buildRunDetail({ report: null })).toBeNull()
  })

  // The Run record card reads every one of its rows out of run.json. When that
  // file could not be read the card is entirely "not recorded" — which renders
  // as a run that wrote nothing rather than as one nobody could look at. The
  // reason has to reach the view or the page states something false.
  it('carries the state read failure, so an unreadable run.json is not a card full of blanks', () => {
    const failure = { path: '/runs/x/run.json', reason: '/runs/x/run.json is not parsable JSON (60 bytes)' }
    const damaged = buildRunDetail({
      report: { ...REPORT, run: { ...REPORT.run, status: 'unknown', state_read_failure: failure } },
    })

    expect(damaged.run.state_read_failure).toEqual(failure)
    expect(damaged.run.status).toBe('unknown')
    expect(damaged.headline.run_state_readable).toBe(false)
  })

  it('reports the run state as readable for every report that does not say otherwise', () => {
    expect(detail.headline.run_state_readable).toBe(true)
    expect(detail.run.state_read_failure).toBeNull()
    // A pre-fix report on disk has no such field at all. Absent is not damaged.
    expect(buildRunDetail({ report: { ...REPORT, run: { ...REPORT.run } } }).headline.run_state_readable).toBe(true)
  })
})

describe('buildRunDetail — BCIN-8194 v3 presentation evidence', () => {
  const runDir = '/main/output/qa-browser-test/BCIN-8194/runs/20260802T122459Z-361688b5'
  const promptPath = `${runDir}/test_plan.prompt.txt`
  const optionalSeed = `${runDir}/objects_to_create.seed.json`
  const v2Only = `${runDir}/objects_audit_report.md`
  const feedback = `${runDir}/v3_user_feedback.md`
  const report = {
    ...REPORT,
    run: { ...REPORT.run, skill: 'qa-browser-test', finalized_at: '2026-08-02T14:00:00.000Z' },
    stages: [{
      gate: 'qbt_s4_test_plan', stage: 'test_plan', index: 0, ran: true, outcome: 'closed',
      attempts: [attempt(1, { stage: 'test_plan', key: 'test_plan::1', llm_calls: { total: 0, without_output: 0 } })],
    }],
    artifacts: [{
      path: promptPath, declared: false, present: true, bytes: 12_345, sha256: 'a'.repeat(64),
      directions: ['in'], missing: false, touched_by: [{ key: 'test_plan::1', direction: 'in', ts: null }],
    }, ...[optionalSeed, v2Only, feedback].map((path) => ({
      path, declared: false, present: false, bytes: null, sha256: null,
      directions: ['out'], missing: false, touched_by: [{ key: 'test_plan::1', direction: 'out', ts: null }],
    }))],
    llm_calls: [{
      ...REPORT.llm_calls[0], stage: 'test_plan', attempt: 1, prompt_path: promptPath,
      output_path: null, manifest_path: null,
    }],
    metrics: {
      wall_clock_ms: { value: 5_400_000, measurable: true, reason: null },
      llm_tokens_total: { value: { input: 10, output: 20, total: 30 }, measurable: true, reason: null },
      llm_tokens_source: { value: 'mixed', measurable: true, reason: null },
      llm_tokens_unmeasured_calls: { value: 2, measurable: true, reason: null },
    },
    completeness: { verdict: 'pass', evaluated: true, reason: null, violations: [] },
  }
  const executionEvidence = {
    stages: [{
      key: 'test_plan::1', stage: 'test_plan', attempt: 1,
      execution_mode: 'deterministic_projection',
      execution_mode_reason: 'coverage-contract v3 is authoritative',
      expected_llm_calls: 0,
      execution_steps: [{ name: 'manifest_freeze' }, { name: 'scenario_projection', counts: { scenarios: 23 } }],
    }],
    artifacts: [
      { path: optionalSeed, artifact_state: 'not_supplied', applicability_reason: 'no optional seed supplied', activation_condition: '--objects-to-create supplied', impact: 'inventory path remains active' },
      { path: v2Only, artifact_state: 'not_applicable', applicability_reason: 'v2-only audit output', activation_condition: 'coverage contract v2', impact: 'none for v3' },
      { path: feedback, artifact_state: 'skipped', applicability_reason: '--skip-confirm accepted the snapshot', activation_condition: 'operator rejects snapshot', impact: 'none' },
    ],
  }

  it('projects emitted evidence without filename inference or browser file reads', () => {
    const detail = buildRunDetail({
      report,
      executionContract: { version: 3, label: 'v3', status: 'valid' },
      executionEvidence,
    })
    const phase = detail.phases[0]

    expect(detail.headline).toMatchObject({
      wall_clock_ms: 5_400_000,
      llm_tokens_total: 30,
      llm_tokens_source: 'mixed',
      llm_tokens_unmeasured_calls: 2,
    })
    expect(phase.prompts[0]).toMatchObject({ prompt_path: promptPath, prompt_bytes: 12_345 })
    expect(phase).toMatchObject({
      execution_mode: 'deterministic_projection',
      execution_mode_reason: 'coverage-contract v3 is authoritative',
      expected_llm_calls: 0,
      execution_steps: [{ name: 'manifest_freeze' }, { name: 'scenario_projection', counts: { scenarios: 23 } }],
    })
    expect(Object.fromEntries(detail.artifacts.map((row) => [row.path, row.artifact_state])))
      .toMatchObject({ [optionalSeed]: 'not_supplied', [v2Only]: 'not_applicable', [feedback]: 'skipped' })
    expect(detail.artifacts.filter((row) => [optionalSeed, v2Only, feedback].includes(row.path))
      .every((row) => row.artifact_state_source === 'trace')).toBe(true)
    expect(detail.artifacts.filter((row) => [optionalSeed, v2Only, feedback].includes(row.path)).every((row) => !row.missing)).toBe(true)
  })

  it('lets the disk scan invalidate a stale non-present trace state', () => {
    const detail = buildRunDetail({
      report,
      scanned: {
        files: [{ path: optionalSeed, rel_path: 'objects_to_create.seed.json', bytes: 42, mtime: '2026-08-03T01:00:00.000Z' }],
        errors: [], truncated: null,
      },
      executionContract: { version: 3, label: 'v3', status: 'valid' },
      executionEvidence,
    })

    expect(detail.artifacts.find((row) => row.path === optionalSeed)).toMatchObject({
      present: true,
      on_disk: true,
      artifact_state: 'present',
      artifact_state_conflict: true,
    })
    expect(detail.phases[0].artifacts.out.find((row) => row.path === optionalSeed)).toMatchObject({
      present: true,
      on_disk: true,
      artifact_state: 'present',
      artifact_state_conflict: true,
    })
  })

  it('reconciles a retained v2-only ledger path before v3 scan filtering can hide it', () => {
    const detail = buildRunDetail({
      report,
      scanned: {
        files: [{ path: v2Only, rel_path: 'objects_audit_report.md', bytes: 42, mtime: '2026-08-03T01:00:00.000Z' }],
        errors: [], truncated: null,
      },
      executionContract: { version: 3, label: 'v3', status: 'valid' },
      executionEvidence,
    })

    expect(detail.artifacts.find((row) => row.path === v2Only)).toMatchObject({
      present: true,
      on_disk: true,
      artifact_state: 'present',
      artifact_state_conflict: true,
    })
    expect(detail.phases[0].artifacts.out.find((row) => row.path === v2Only)).toMatchObject({
      present: true,
      on_disk: true,
      artifact_state: 'present',
      artifact_state_conflict: true,
    })
  })

  it('lets a complete disk scan invalidate a stale present trace state', () => {
    const detail = buildRunDetail({
      report,
      scanned: { files: [], errors: [], truncated: null },
      executionContract: { version: 3, label: 'v3', status: 'valid' },
      executionEvidence,
    })

    expect(detail.artifacts.find((row) => row.path === promptPath)).toMatchObject({
      present: false,
      on_disk: false,
      missing: true,
      artifact_state: 'missing_required',
      artifact_state_conflict: true,
    })
    expect(detail.phases[0].artifacts.in.find((row) => row.path === promptPath)).toMatchObject({
      present: false,
      on_disk: false,
      missing: true,
      artifact_state: 'missing_required',
      artifact_state_conflict: true,
    })
  })

  it('joins all six retained-run prompt sizes from the scan when the ledger never declared them', () => {
    const retainedPrompts = [
      ['dependency_classification::1::dep-classifier::classifier-output.json', 'dependency_classification', '.staging/objects-to-create/classifier-output.json.prompt.txt', 22_115],
      ['execution::1::unit::campaign_83808155:master::1', 'execution', 'scenarios/campaign_83808155:master/attempts/1/result.json.prompt.txt', 24_768],
      ['execution::1::unit::campaign_fcaab110:master::1', 'execution', 'scenarios/campaign_fcaab110:master/attempts/1/result.json.prompt.txt', 24_696],
      ['final_report::1::final-report::final_report.md', 'final_report', 'final_report.md.prompt.txt', 11_756],
      ['repro_report::1::reverification-report::reverification_report.md', 'repro_report', 'reverification_report.md.prompt.txt', 890],
      ['suggestion_generation::1::improvement-suggester::improvement_suggestions.md', 'suggestion_generation', 'improvement_suggestions.md.prompt.txt', 1_501],
    ].map(([callId, stage, relPath, bytes]) => ({ callId, stage, path: `${runDir}/${relPath}`, relPath, bytes }))
    const half = ({ callId, stage, path }, lifecycle, sequence, over = {}) => ({
      kind: 'llm', call_id: callId, stage, attempt: 1, lifecycle,
      ts: `2026-08-02T12:${String(sequence).padStart(2, '0')}:00.000Z`,
      prompt_path: path, output_path: path.replace(/\.prompt\.txt$/, ''),
      tokens: lifecycle === 'completed' ? { value: { input: 10, output: 20 }, measurable: true, reason: null } : null,
      ...over,
    })
    const [dependency, campaign838, fca, finalReport, reproReport, improvement] = retainedPrompts
    const master838 = `${runDir}/scenarios/campaign_83808155:master/result.json.prompt.txt`
    const masterFca = `${runDir}/scenarios/campaign_fcaab110:master/result.json.prompt.txt`
    const rawCalls = [
      half(dependency, 'dispatched', 25), half(dependency, 'completed', 27),
      half(campaign838, 'dispatched', 28, { prompt_path: master838 }),
      half(campaign838, 'failed', 29, { prompt_path: master838 }),
      half(campaign838, 'dispatched', 34), half(campaign838, 'completed', 41, {
        prompt_path: master838, output_path: master838.replace(/\.prompt\.txt$/, ''),
      }),
      half(fca, 'dispatched', 35), half(fca, 'completed', 42, {
        prompt_path: masterFca, output_path: masterFca.replace(/\.prompt\.txt$/, ''),
      }),
      half(finalReport, 'dispatched', 43), half(finalReport, 'completed', 46),
      half(reproReport, 'dispatched', 47), half(reproReport, 'completed', 48),
      half(improvement, 'dispatched', 49), half(improvement, 'completed', 50),
    ]
    const detail = buildRunDetail({
      report: {
        ...report,
        artifacts: report.artifacts.filter((artifact) => artifact.path !== promptPath),
        llm_calls: foldLlmRecords(rawCalls),
      },
      executionContract: { version: 3, label: 'v3', status: 'valid' },
      executionEvidence,
      scanned: {
        files: retainedPrompts.map(({ path, relPath, bytes }) => ({
          path, rel_path: relPath, bytes,
          mtime: '2026-08-02T12:25:00.000Z',
        })),
        errors: [],
        truncated: null,
      },
    })

    expect(detail.llm_calls.map((call) => call.prompt_bytes)).toEqual(retainedPrompts.map((row) => row.bytes))
    expect(detail.llm_calls.find((call) => call.call_id === fca.callId)).toMatchObject({
      prompt_path: fca.path,
      prompt_bytes: fca.bytes,
      output_path: masterFca.replace(/\.prompt\.txt$/, ''),
    })
    expect(detail.llm_calls.find((call) => call.call_id === improvement.callId).prompt_path).toBe(improvement.path)
    expect(retainedPrompts.every(({ path, bytes }) => detail.artifacts.some((artifact) => (
      artifact.path === path && artifact.origin === 'referenced' && artifact.bytes === bytes && artifact.on_disk
    )))).toBe(true)
  })
})

// The operator prompt panel, and why it has three states rather than two.
//
// `operator_request: null` used to mean any of: nobody passed --request-file, the
// file was there and unreadable, or the run predates the flag. The panel had one
// sentence for all three, so an instrumentation failure read exactly like a
// deliberate omission — the shape of silence this whole layer exists to remove.
describe('buildRunDetail — the operator request', () => {
  const withProvenance = (provenance) => buildRunDetail({
    report: { ...REPORT, run: { ...REPORT.run, provenance: { ...REPORT.run.provenance, ...provenance } } },
  }).run.operator_request

  it('reports a captured request as measurable, with its text', () => {
    const request = withProvenance({
      operator_request: { text: 'qa BCIN-8194 end to end', sha256: 'a'.repeat(64), captured_at: '2026-07-28T03:41:06Z', bytes: 23 },
    })
    expect(request.measurable).toBe(true)
    expect(request.text).toBe('qa BCIN-8194 end to end')
    expect(request.reason).toBeNull()
  })

  it("prefers the run's own recorded reason over the generic one", () => {
    const reason = 'could not read the operator request at /tmp/typo.txt (ENOENT: no such file or directory)'
    const request = withProvenance({
      operator_request: null,
      operator_request_capture: { captured: false, reason, checked_at: '2026-07-28T03:41:06Z', source: '/tmp/typo.txt' },
    })
    expect(request.measurable).toBe(false)
    expect(request.reason).toBe(reason)
  })

  // The generic sentence is still the honest answer for a run that never recorded
  // a capture attempt at all — every run on disk before this field existed.
  it('falls back to the generic reason when the run recorded no capture attempt', () => {
    const request = withProvenance({ operator_request: null })
    expect(request.measurable).toBe(false)
    expect(request.reason).toMatch(/--request-file/)
  })

  // A gap record whose reason went missing must not blank the panel: an empty
  // string here would render a card with no explanation at all, which is worse
  // than the generic sentence it replaced.
  it('falls back to the generic reason when a gap record carries an empty one', () => {
    const request = withProvenance({
      operator_request: null,
      operator_request_capture: { captured: false, reason: '   ', checked_at: null, source: null },
    })
    expect(request.reason).toMatch(/--request-file/)
  })
})

describe('buildRunDetail — findings summary', () => {
  it('carries a clean summary explicitly', () => {
    const findings = { schema_version: 1, total: 0, consolidated_count: 0, attributed_count: 0, reconciliation_status: 'reconciled', units: [], evidence_paths: [] }
    expect(buildRunDetail({ report: { ...REPORT, findings_summary: findings } }).findings_summary).toEqual(findings)
  })

  it('carries nonzero unit rows and artifact paths without recomputing them', () => {
    const findings = {
      total: 1, consolidated_count: 1, attributed_count: 1, reconciliation_status: 'reconciled',
      units: [{ unit_id: 'scenario-01', unit_type: 'scenario', count: 1, finding_types: ['selector'], artifact_path: '/run/scenarios/scenario-01/findings.jsonl' }],
      evidence_paths: ['/run/scenarios/scenario-01/findings.jsonl'],
    }
    const detail = buildRunDetail({ report: { ...REPORT, findings_summary: findings } })
    expect(detail.findings_summary.total).toBe(1)
    expect(detail.findings_summary.units[0]).toMatchObject({ unit_id: 'scenario-01', finding_types: ['selector'] })
  })

  it('retains authoritative-input failures instead of coercing them to a clean zero', () => {
    const findings = {
      schema_version: 1, total: 0, consolidated_count: 0, attributed_count: 0,
      authoritative_input_status: 'malformed',
      reconciliation_status: 'authoritative_input_malformed',
      reconciliation_errors: ['line 1: invalid JSON'],
      units: [], evidence_paths: ['/run/strategy-test/findings.jsonl'],
    }

    expect(buildRunDetail({ report: { ...REPORT, findings_summary: findings } }).findings_summary)
      .toEqual(findings)
  })
})

describe('buildRunDetail — honest USD headline and paused vs halted', () => {
  const pausedStage = (stage) => ({
    gate: stage, stage, index: 0, post_completion: false, ran: true, outcome: 'paused',
    attempts: [attempt(1, { stage, key: `${stage}::1`, outcome: 'paused' })],
  })

  it('shows an estimated complete total instead of hiding it behind unmeasuredCalls', () => {
    const detail = buildRunDetail({
      report: {
        ...REPORT,
        metrics: {
          ...REPORT.metrics,
          llm_tokens_unmeasured_calls: { value: 0, measurable: true, reason: null },
          llm_cost_usd: { value: 0.03165, measurable: true, reason: null },
          llm_cost_status: { value: 'estimated', measurable: true, reason: null },
          llm_cost_reason: { value: 'at least one contributing token_source is estimated', measurable: true, reason: null },
        },
      },
    })
    expect(detail.headline.llm_cost_usd).toBe(0.03165)
    expect(detail.headline.llm_cost_status).toBe('estimated')
    expect(detail.headline.llm_cost_reason).toMatch(/estimated/)
  })

  it('shows a partial floor with its status instead of hiding the number', () => {
    const detail = buildRunDetail({
      report: {
        ...REPORT,
        metrics: {
          ...REPORT.metrics,
          llm_tokens_unmeasured_calls: { value: 1, measurable: true, reason: null },
          llm_cost_usd: { value: 0.03, measurable: true, reason: null },
          llm_cost_status: { value: 'partial', measurable: true, reason: null },
          llm_cost_reason: { value: '1 of 2 llm call(s) costed; the USD figure is a floor', measurable: true, reason: null },
        },
      },
    })
    expect(detail.headline.llm_cost_usd).toBe(0.03)
    expect(detail.headline.llm_cost_status).toBe('partial')
  })

  it('never projects unavailable cost as a billed zero', () => {
    const detail = buildRunDetail({
      report: {
        ...REPORT,
        metrics: {
          ...REPORT.metrics,
          llm_tokens_unmeasured_calls: { value: 1, measurable: true, reason: null },
          llm_cost_usd: { value: null, measurable: false, reason: '1 llm call(s) recorded and none had both measured tokens and a matching rate' },
          llm_cost_status: { value: 'unavailable', measurable: true, reason: null },
          llm_cost_reason: { value: '1 llm call(s) recorded and none had both measured tokens and a matching rate', measurable: true, reason: null },
        },
      },
    })
    expect(detail.headline.llm_cost_usd).toBeNull()
    expect(detail.headline.llm_cost_status).toBe('unavailable')
  })

  it('projects per-call cost beside tokens and leaves unmeasured calls without $0.00', () => {
    const detail = buildRunDetail({ report: REPORT })
    const priced = detail.llm_calls.find((call) => call.call_id === 'phase5a::1::qa-reviewer')
    const hole = detail.llm_calls.find((call) => call.call_id === 'phase5a::2::qa-reviewer')
    expect(priced.cost_usd).toBeCloseTo(0.00165, 10)
    expect(priced.cost_status).toBe('estimated')
    expect(hole.cost_usd).toBeNull()
    expect(hole.cost_status).toBe('unavailable')
  })

  it('renders a paused phase_halt as halted, not as spawn-pause', () => {
    const reason = 'plan-unconfirmed: operator has not approved the contract'
    const detail = buildRunDetail({
      report: {
        ...REPORT,
        stages: [pausedStage('plan')],
        errors: {
          failed_stages: [],
          gate_failures: [],
          steps_by_path: [{
            step: 'phase_halt', status: 'halted', outcome_code: 'plan_unconfirmed', count: 1,
            stages: ['plan::1'], sample_reason: reason,
            occurrences: [{ stage: 'plan', attempt: 1, key: 'plan::1', reason }],
          }],
        },
      },
    })
    const plan = phaseOf(detail, 'plan')
    expect(plan.disposition).toBe('halted')
    expect(plan.is_failure).toBe(false)
    expect(plan.steps[0].sample_reason).toMatch(/plan-unconfirmed/)
    expect(plan.disposition_label).toMatch(/plan-unconfirmed/)
  })

  it('keeps a spawn-pause without phase_halt as paused', () => {
    const detail = buildRunDetail({
      report: {
        ...REPORT,
        stages: [pausedStage('analyze')],
        errors: { failed_stages: [], gate_failures: [], steps_by_path: [] },
      },
    })
    expect(phaseOf(detail, 'analyze').disposition).toBe('paused')
  })
})
