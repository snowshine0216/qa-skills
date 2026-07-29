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
import {
  DASHBOARD_VIEW_SCHEMA_VERSION,
  buildL0,
  buildFeatureTimeline,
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
    { stage: 'phase5a', attempt: 1, call_id: 'phase5a::1::qa-reviewer', lifecycle: 'completed', agent_name: 'qa-reviewer', model: { value: 'opus', measurable: true, reason: null }, tokens: { value: { input: 10, output: 20 }, measurable: true, reason: null }, token_source: 'estimated', duration_ms: 100, output_path: '/main/o.md', prompt_path: '/main/p.txt' },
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

const INDEX_ROWS = [
  indexRow({ run_id: '20260717T011413Z-6d796d22', gate_violations: 14 }),
  indexRow({ run_id: '20260724T084616Z-bd9fc994', gate_violations: 15 }),
  indexRow({ run_id: '20260727T111947Z-b9510658', status: 'abandoned', finalized_at: null, version: '0.15.53.0', fingerprint: 'fdaf65fa148d', gate_violations: 2 }),
  indexRow({ run_id: '20260728T034041Z-020d2b9d', version: '0.15.53.0', fingerprint: '001757df1c13', gate_violations: 4 }),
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

describe('buildFeatureTimeline', () => {
  it('returns the one feature asked for, with its runs oldest-first', () => {
    const timeline = buildFeatureTimeline(INDEX, { skill: 'qa-plan-orchestrator', feature: 'BCIN-8194' })
    expect(timeline.runs.map((run) => run.run_id)).toEqual([
      '20260717T011413Z-6d796d22',
      '20260724T084616Z-bd9fc994',
      '20260727T111947Z-b9510658',
      '20260728T034041Z-020d2b9d',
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
    // An unmeasurable field is not zero. It is unmeasured, and it says why.
    expect(calls[1].tokens_total).toBeNull()
    expect(calls[1].tokens_reason).toBe('not observed')
  })

  it('carries the skipped steps onto the phase that skipped them', () => {
    const steps = phaseOf(detail, 'phase0').steps
    expect(steps.map((row) => row.step)).toEqual(['confluence_page_title', 'jira_feature_summary'])
    expect(steps[0].sample_reason).toMatch(/confluence credentials absent/)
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
