// `measured(null)` vs `unmeasurable(reason)` must never collapse.
//
// The confluence fetcher running and producing null is a FACT about the run.
// Nobody having looked is a HOLE IN THE INSTRUMENTATION. Rendering both as a
// blank is the failure the whole `{ value, measurable, reason }` shape exists to
// prevent, and a metric registry is where the two are most tempting to merge.
import { describe, it, expect } from 'vitest'
import { buildGateRecord, buildIoRecord, buildStageRecord, buildStepRecord } from '../events.mjs'
import { buildLlmDispatch, buildLlmCompletion } from '../llm.mjs'
import { isUnmeasurable, measured } from '../schema.mjs'
import { METRIC_IDS, METRIC_EXTRACTORS, extractMetrics } from '../metrics/index.mjs'
import { buildArtifactLedger } from '../artifactLedger.mjs'
import { analyzeErrors } from '../errorAnalysis.mjs'
import { rollupStages } from '../stageRollup.mjs'
import { foldLlmRecords } from '../llm.mjs'

const PIPELINE = Object.freeze([
  { gate: 'phase_0_runtime_setup', stage: 'phase0', index: 0 },
  { gate: 'phase_1_evidence_gathering', stage: 'phase1', index: 1 },
  { gate: 'phase_4c_compress', stage: 'phase4c', index: 2 },
])

const T0 = '2026-07-24T08:46:16.000Z'
const T1 = '2026-07-24T08:46:20.000Z'

const costOpen = (stage, attempt = 1, timestamp = T0) => ({ kind: 'start', stage, attempt, timestamp, lifecycle: 'open' })
const costEnd = (stage, lifecycle = 'close', attempt = 1, timestamp = T1) =>
  ({ kind: 'end', stage, attempt, timestamp, lifecycle })
const stage = (s, lifecycle, attempt = 1) => buildStageRecord({ stage: s, attempt, timestamp: T0, lifecycle })

function contextFor({ costEvents = [], traceRecords = [], runJson = {}, status = 'finalized' } = {}) {
  return {
    pipeline: PIPELINE,
    costEvents,
    traceRecords,
    runJson,
    status,
    stages: rollupStages({ pipeline: PIPELINE, costEvents, traceRecords }),
    artifacts: buildArtifactLedger({ traceRecords }),
    errors: analyzeErrors({ traceRecords }),
    calls: foldLlmRecords(traceRecords),
  }
}

describe('the registry itself', () => {
  it('renders EVERY metric id, always — a metric with no source is unmeasurable, never absent', () => {
    const metrics = extractMetrics(contextFor())

    expect(Object.keys(metrics).sort()).toEqual([...METRIC_IDS].sort())
  })

  it('gives every field the { value, measurable, reason } shape', () => {
    const metrics = extractMetrics(contextFor())

    for (const [id, field] of Object.entries(metrics)) {
      expect(field, id).toHaveProperty('measurable')
      expect(field, id).toHaveProperty('value')
      expect(field, id).toHaveProperty('reason')
      if (field.measurable === false) expect(field.reason, id).toBeTruthy()
    }
  })

  it('has a unique id and a description per extractor', () => {
    const ids = METRIC_EXTRACTORS.map((extractor) => extractor.id)

    expect(new Set(ids).size).toBe(ids.length)
    expect(METRIC_EXTRACTORS.every((extractor) => typeof extractor.describe === 'string' && extractor.describe)).toBe(true)
  })

  // Every tag, metric and verdict is computed by CODE (plan's tag-derivation
  // policy). An extractor that throws must not take the report down with it, and
  // must not silently vanish either.
  it('renders an extractor that throws as unmeasurable, naming the failure', () => {
    const exploding = [{ id: 'boom', describe: 'always throws', extract: () => { throw new Error('nope') } }]
    const metrics = extractMetrics(contextFor(), exploding)

    expect(isUnmeasurable(metrics.boom)).toBe(true)
    expect(metrics.boom.reason).toMatch(/nope/)
  })

  it('renders an extractor returning a bare scalar as unmeasurable rather than trusting it', () => {
    const sloppy = [{ id: 'bare', describe: 'forgets the shape', extract: () => 7 }]

    expect(isUnmeasurable(extractMetrics(contextFor(), sloppy).bare)).toBe(true)
  })
})

describe('stage metrics', () => {
  const context = contextFor({
    costEvents: [
      costOpen('phase0'), costEnd('phase0'),
      costOpen('phase1'),
    ],
    traceRecords: [stage('phase0', 'open'), stage('phase0', 'close'), stage('phase1', 'open')],
  })

  it('counts the reserved row set, what ran, and what did not', () => {
    const metrics = extractMetrics(context)

    expect(metrics.stages_reserved).toEqual(measured(3))
    expect(metrics.stages_ran).toEqual(measured(2))
    expect(metrics.stages_not_run).toEqual(measured(1))
  })

  // A paused stage is the NORMAL end state of every spawning phase. Counting it
  // as a failure would make the median run look broken.
  it('counts paused separately from failed', () => {
    const metrics = extractMetrics(context)

    expect(metrics.stages_paused).toEqual(measured(1))
    expect(metrics.stages_failed).toEqual(measured(0))
  })

  it('counts untraced stages, which is a claim about instrumentation not about the pipeline', () => {
    const metrics = extractMetrics(contextFor({
      costEvents: [costOpen('phase0'), costEnd('phase0')], traceRecords: [],
    }))

    expect(metrics.stages_untraced).toEqual(measured(1))
  })
})

describe('timing metrics', () => {
  it('measures wall clock from started_at to finalized_at', () => {
    const metrics = extractMetrics(contextFor({
      runJson: { started_at: '2026-07-24T08:46:16.000Z', finalized_at: '2026-07-24T13:23:42.000Z' },
    }))

    expect(metrics.wall_clock_ms).toEqual(measured(16646000))
  })

  it('renders wall clock unmeasurable — not zero, not null-measured — for an unfinalized run', () => {
    const metrics = extractMetrics(contextFor({ runJson: { started_at: T0, finalized_at: null }, status: 'abandoned' }))

    expect(isUnmeasurable(metrics.wall_clock_ms)).toBe(true)
    expect(metrics.wall_clock_ms.reason).toMatch(/finalized_at/)
  })

  it('sums attempt durations from the cost tracker clock', () => {
    const metrics = extractMetrics(contextFor({
      costEvents: [costOpen('phase0'), costEnd('phase0')],
      traceRecords: [stage('phase0', 'open'), stage('phase0', 'close')],
    }))

    expect(metrics.stage_time_ms_total).toEqual(measured(4000))
  })

  // The (e) distinction, stated three ways in one metric.
  it('distinguishes "the run ran no stage" from "no stage carries both timestamps"', () => {
    const noStages = extractMetrics(contextFor()).longest_stage
    const noTiming = extractMetrics(contextFor({
      costEvents: [costOpen('phase1')], traceRecords: [stage('phase1', 'open')],
    })).longest_stage
    const timed = extractMetrics(contextFor({
      costEvents: [costOpen('phase0'), costEnd('phase0')],
      traceRecords: [stage('phase0', 'open'), stage('phase0', 'close')],
    })).longest_stage

    expect(noStages).toEqual(measured(null))
    expect(isUnmeasurable(noTiming)).toBe(true)
    expect(timed).toEqual(measured({ key: 'phase0::1', stage: 'phase0', duration_ms: 4000 }))
  })
})

describe('llm metrics', () => {
  const call = { stage: 'phase0', attempt: 1, callId: 'phase0::1::a::o.md', agentId: 'a', outputPath: '/o.md' }

  it('counts folded calls and the ones that never produced an output', () => {
    const metrics = extractMetrics(contextFor({
      traceRecords: [
        buildLlmDispatch({ ...call, timestamp: T0 }),
        buildLlmCompletion({ ...call, timestamp: T1, tokens: measured({ input: 10, output: 20 }), tokenSource: 'reported' }),
        buildLlmDispatch({ ...call, callId: 'phase0::1::b::p.md', agentId: 'b', outputPath: '/p.md', timestamp: T0 }),
      ],
    }))

    expect(metrics.llm_calls_total).toEqual(measured(2))
    expect(metrics.llm_calls_without_output).toEqual(measured(1))
  })

  it('sums only the calls whose tokens were measured, and says how many were not', () => {
    const metrics = extractMetrics(contextFor({
      traceRecords: [
        buildLlmCompletion({ ...call, timestamp: T1, tokens: measured({ input: 10, output: 20 }), tokenSource: 'reported' }),
        buildLlmDispatch({ ...call, callId: 'phase0::1::b::p.md', agentId: 'b', outputPath: '/p.md', timestamp: T0 }),
      ],
    }))

    expect(metrics.llm_tokens_total).toEqual(measured({ input: 10, output: 20, total: 30 }))
    expect(metrics.llm_tokens_unmeasured_calls).toEqual(measured(1))
  })

  it('renders the token total unmeasurable when calls exist and none of them measured tokens', () => {
    const metrics = extractMetrics(contextFor({ traceRecords: [buildLlmDispatch({ ...call, timestamp: T0 })] }))

    expect(isUnmeasurable(metrics.llm_tokens_total)).toBe(true)
  })

  it('reports zero, measured, when the run made no llm call at all', () => {
    expect(extractMetrics(contextFor()).llm_tokens_total).toEqual(measured({ input: 0, output: 0, total: 0 }))
  })

  // The 2026-07-24 BCIN-8194 pilot's llm_tokens_total was 144,646 against a
  // harness-measured ~2,579,769 — off by 17.8x, because every subagent reported
  // a zeroed `## Usage` block and the estimator can only see prompt/output bytes.
  // Per-call token_source already said `estimated`; the AGGREGATE did not, so the
  // number read as measured. This badge travels with the total so no consumer —
  // S7, a future dashboard — can render one without the other.
  it('badges an all-estimated total as estimated', () => {
    const metrics = extractMetrics(contextFor({
      traceRecords: [
        buildLlmCompletion({ ...call, timestamp: T1, tokens: measured({ input: 10, output: 20 }), tokenSource: 'estimated' }),
      ],
    }))

    expect(metrics.llm_tokens_source).toEqual(measured('estimated'))
  })

  it('badges an all-reported total as reported', () => {
    const metrics = extractMetrics(contextFor({
      traceRecords: [
        buildLlmCompletion({ ...call, timestamp: T1, tokens: measured({ input: 10, output: 20 }), tokenSource: 'reported' }),
      ],
    }))

    expect(metrics.llm_tokens_source).toEqual(measured('reported'))
  })

  it('badges a mixed total as mixed — the worst case to render unqualified', () => {
    const metrics = extractMetrics(contextFor({
      traceRecords: [
        buildLlmCompletion({ ...call, timestamp: T1, tokens: measured({ input: 10, output: 20 }), tokenSource: 'reported' }),
        buildLlmCompletion({
          ...call, callId: 'phase0::1::b::p.md', agentId: 'b', outputPath: '/p.md',
          timestamp: T1, tokens: measured({ input: 5, output: 5 }), tokenSource: 'estimated',
        }),
      ],
    }))

    expect(metrics.llm_tokens_source).toEqual(measured('mixed'))
  })

  it('renders the badge unmeasurable when no call sourced tokens — there is no total to badge', () => {
    const metrics = extractMetrics(contextFor({ traceRecords: [buildLlmDispatch({ ...call, timestamp: T0 })] }))

    expect(isUnmeasurable(metrics.llm_tokens_source)).toBe(true)
  })

  it('reports no badge, measured as none, when the run made no llm call at all', () => {
    expect(extractMetrics(contextFor()).llm_tokens_source).toEqual(measured('none'))
  })

  it('does not bless an unknown token provenance label', () => {
    const metrics = extractMetrics(contextFor({
      traceRecords: [
        buildLlmCompletion({
          ...call, timestamp: T1, tokens: measured({ input: 10, output: 20 }), tokenSource: 'copied_from_chat',
        }),
      ],
    }))

    expect(isUnmeasurable(metrics.llm_tokens_source)).toBe(true)
    expect(metrics.llm_tokens_source.reason).toContain('copied_from_chat')
  })

  it('does not double count cache provenance fields as input tokens', () => {
    const metrics = extractMetrics(contextFor({
      traceRecords: [buildLlmCompletion({
        ...call, timestamp: T1,
        tokens: measured({ input: 10, output: 20, cache_read: 7, cache_creation: 3 }),
        tokenSource: 'exact',
      })],
    }))

    expect(metrics.llm_tokens_total).toEqual(measured({ input: 10, output: 20, total: 30 }))
    expect(metrics.llm_tokens_source).toEqual(measured('exact'))
  })
})

describe('outcome-code hygiene', () => {
  // S4's convention: a step reason's first token is a machine-readable outcome
  // code, so the reducer can group failure PATHS rather than statuses. The
  // 2026-07-27 pilot found jira_feature_summary emitting bare prose, which
  // grouped under a null code and made "both phase-0 enrichments failed" — the
  // thing that degraded the whole wiki query — invisible to grouping.
  //
  // Fixing the one site fixes the instance. Counting the violation is what stops
  // the class.
  it('counts a non-ok step whose reason carries no outcome code', () => {
    const metrics = extractMetrics(contextFor({
      traceRecords: [
        buildStepRecord({
          stage: 'phase0', attempt: 1, timestamp: T0, name: 'jira_feature_summary',
          status: 'skipped', reason: 'jira returned no summary for BCIN-8194',
        }),
      ],
    }))

    expect(metrics.steps_without_outcome_code).toEqual(measured(1))
  })

  it('counts zero when every non-ok step leads with its code', () => {
    const metrics = extractMetrics(contextFor({
      traceRecords: [
        buildStepRecord({
          stage: 'phase0', attempt: 1, timestamp: T0, name: 'jira_feature_summary',
          status: 'skipped', reason: 'no_summary: jira returned no summary for BCIN-8194',
        }),
      ],
    }))

    expect(metrics.steps_without_outcome_code).toEqual(measured(0))
  })

  it('is zero on a run with no step records at all', () => {
    expect(extractMetrics(contextFor()).steps_without_outcome_code).toEqual(measured(0))
  })
})

describe('artifact and error metrics', () => {
  it('counts declared artifacts and the ones that never landed', () => {
    const metrics = extractMetrics(contextFor({
      traceRecords: [
        buildIoRecord({ stage: 'phase0', attempt: 1, timestamp: T0, direction: 'out', path: '/a', declared: true, present: true, bytes: 12 }),
        buildIoRecord({ stage: 'phase0', attempt: 1, timestamp: T0, direction: 'out', path: '/b', declared: true, present: false }),
      ],
    }))

    expect(metrics.artifacts_total).toEqual(measured(2))
    expect(metrics.artifacts_missing).toEqual(measured(1))
    expect(metrics.artifact_bytes_total).toEqual(measured(12))
  })

  it('counts failed and skipped steps separately, and distinct failure PATHS separately again', () => {
    const metrics = extractMetrics(contextFor({
      traceRecords: [
        buildStepRecord({ stage: 'phase0', attempt: 1, timestamp: T0, name: 'x', status: 'skipped', reason: 'no_seed_url: a' }),
        buildStepRecord({ stage: 'phase0', attempt: 1, timestamp: T0, name: 'x', status: 'skipped', reason: 'missing_env: b' }),
        buildStepRecord({ stage: 'phase0', attempt: 1, timestamp: T0, name: 'y', status: 'failed', reason: 'http_error: c' }),
      ],
    }))

    expect(metrics.steps_skipped).toEqual(measured(2))
    expect(metrics.steps_failed).toEqual(measured(1))
    expect(metrics.failure_paths_distinct).toEqual(measured(3))
  })

  it('counts failing validator gates', () => {
    const metrics = extractMetrics(contextFor({
      traceRecords: [buildGateRecord({ stage: 'phase0', attempt: 1, timestamp: T0, gate: 'g', verdict: 'fail', violations: ['v'] })],
    }))

    expect(metrics.gate_failures).toEqual(measured(1))
  })

  it('reads validation rounds from run.json, and says so when run.json carries none', () => {
    expect(extractMetrics(contextFor({ runJson: { validation_history: [{}, {}] } })).validation_rounds).toEqual(measured(2))
    expect(isUnmeasurable(extractMetrics(contextFor({ runJson: null })).validation_rounds)).toBe(true)
  })
})
