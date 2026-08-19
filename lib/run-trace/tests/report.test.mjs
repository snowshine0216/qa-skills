import { describe, it, expect } from 'vitest'
import { buildIoRecord, buildStageRecord, buildStepRecord } from '../events.mjs'
import { buildLlmDispatch, buildLlmCompletion } from '../llm.mjs'
import { UNKNOWN_FINGERPRINT } from '../digest.mjs'
import { isUnmeasurable } from '../schema.mjs'
import { REPORT_SCHEMA_VERSION, buildRunReport } from '../report.mjs'

const PIPELINE = Object.freeze([
  { gate: 'phase_0_runtime_setup', stage: 'phase0', index: 0 },
  { gate: 'phase_1_evidence_gathering', stage: 'phase1', index: 1 },
  { gate: 'phase_7_finalization', stage: 'phase7', index: 2 },
])

const T0 = '2026-07-24T08:46:16.000Z'
const T1 = '2026-07-24T08:46:20.000Z'
const GENERATED_AT = '2026-07-24T14:00:00.000Z'

const costOpen = (stage, attempt = 1, timestamp = T0) => ({ kind: 'start', stage, attempt, timestamp, lifecycle: 'open' })
const costEnd = (stage, lifecycle = 'close', attempt = 1, timestamp = T1) =>
  ({ kind: 'end', stage, attempt, timestamp, lifecycle })
const stage = (s, lifecycle, attempt = 1) => buildStageRecord({ stage: s, attempt, timestamp: T0, lifecycle })

const RUN_JSON = Object.freeze({
  run_key: 'bd9fc994-aaaa-bbbb-cccc-ddddeeeeffff',
  started_at: T0,
  finalized_at: '2026-07-24T13:23:42.000Z',
  version_at_start: '0.15.49',
  version_at_finalize: '0.15.52.0',
  version_drifted: true,
  git_sha: 'abc1234',
  flags: ['--refine'],
  validation_history: [{ phase: 'phase5a' }],
})

const baseArgs = (overrides = {}) => ({
  pipeline: PIPELINE,
  costEvents: [costOpen('phase0'), costEnd('phase0')],
  traceRecords: [stage('phase0', 'open'), stage('phase0', 'close')],
  runJson: RUN_JSON,
  skill: 'qa-plan-orchestrator',
  feature: 'BCIN-8194',
  runId: '20260724T084616Z-bd9fc994',
  generatedAt: GENERATED_AT,
  ...overrides,
})

describe('buildRunReport — envelope and identity', () => {
  it('stamps the schema version and the generation time it was handed', () => {
    const report = buildRunReport(baseArgs())

    expect(report.report_schema_version).toBe(REPORT_SCHEMA_VERSION)
    expect(report.generated_at).toBe(GENERATED_AT)
  })

  // The version moves on BREAKING changes only — see report.mjs's header for
  // what counts. Pinned to the literal so that adding an additive field cannot
  // bump it as a reflex, and so that a real bump has to arrive with the
  // compatibility read the rule requires (this line is the reminder).
  it('is still at the version whose contract every archived run_report.json was written against', () => {
    expect(REPORT_SCHEMA_VERSION).toBe(1)
  })

  // `state_read_failure` is the additive field the rule was written for. A
  // report reduced from a run.json that read cleanly must carry it as null
  // rather than omit it, so a consumer never has to tell "absent because old"
  // from "absent because healthy" — which is what makes the no-bump safe.
  it('emits the additive state_read_failure field as null rather than omitting it', () => {
    const report = buildRunReport(baseArgs())

    expect(report.run).toHaveProperty('state_read_failure')
    expect(report.run.state_read_failure).toBeNull()
  })

  it('carries the run locator so the durable record can be found from the report alone', () => {
    const report = buildRunReport(baseArgs())

    expect(report.run).toMatchObject({
      skill: 'qa-plan-orchestrator',
      feature: 'BCIN-8194',
      run_id: '20260724T084616Z-bd9fc994',
      run_key: RUN_JSON.run_key,
      started_at: T0,
      finalized_at: RUN_JSON.finalized_at,
      status: 'finalized',
    })
  })

  it('preserves explainable wiki query sources and decisions in the reduced report', () => {
    const wiki = {
      wiki_query_sources: [{ source: 'feature_key', text: 'BCIN-8194' }],
      wiki_retrieval_decisions: [{ slug: 'history-list', disposition: 'selected', score: 9 }],
    }
    const report = buildRunReport(baseArgs({ runJson: { ...RUN_JSON, ...wiki } }))
    expect(report.run.wiki_retrieval).toEqual({
      query_sources: wiki.wiki_query_sources,
      decisions: wiki.wiki_retrieval_decisions,
    })
  })

  it('forwards the append-only decision_chain from run.json', () => {
    const decision_chain = [{
      event: 'asked', phase_id: 'phase2_5', ts: T0, reason: 'HALT_ROUTING_UNCONFIRMED',
    }]
    const report = buildRunReport(baseArgs({ runJson: { ...RUN_JSON, decision_chain } }))

    expect(report.run.decision_chain).toEqual(decision_chain)
  })

  it('emits an empty decision_chain rather than omitting it when run.json has none', () => {
    const report = buildRunReport(baseArgs())

    expect(report.run).toHaveProperty('decision_chain')
    expect(report.run.decision_chain).toEqual([])
  })

  it('carries both provenance stamps and the drift flag, because VERSION is a range not a point', () => {
    const report = buildRunReport(baseArgs())

    expect(report.run.provenance).toMatchObject({
      version_at_start: '0.15.49',
      version_at_finalize: '0.15.52.0',
      version_drifted: true,
      git_sha: 'abc1234',
      flags: ['--refine'],
    })
  })

  it('carries ablation identity and budget from run.json without inventing it for ordinary runs', () => {
    const experiment = {
      experiment_id: 'qpo-ablation-v4', arm_id: 'dynamic-lt5', trial_id: 'smoke-1',
      source_snapshot_sha256: 'a'.repeat(64), workflow_id: 'adaptive-gated-v1',
      template_sha256: 'd'.repeat(64),
      subagent_budget: 4, subagent_calls_used: 3,
    }
    const report = buildRunReport(baseArgs({ runJson: { ...RUN_JSON, experiment } }))
    expect(report.run.provenance.experiment).toEqual(experiment)
    expect(buildRunReport(baseArgs()).run.provenance.experiment).toBeNull()
  })

  // S7 compares REPORTS. The facts below exist elsewhere in a run (task.json, the
  // parity shard, the reuse manifest) but the report builds provenance from
  // run.json alone, so without them a cohort cannot tell a parity-port run from a
  // new-surface one, or a carried-forward run from a full one — which are the
  // backtest's stratification axis and its biggest confounder respectively.
  it('carries the feature decision, so a cohort can stratify by feature type', () => {
    const report = buildRunReport(baseArgs({
      runJson: {
        ...RUN_JSON,
        feature_type: 'parity-port',
        legacy_reference: 'MicroStrategy Web History List subscription',
        capability_applicability: 'required',
        routing_source: 'parity-map',
      },
    }))

    expect(report.run.provenance).toMatchObject({
      feature_type: 'parity-port',
      legacy_reference: 'MicroStrategy Web History List subscription',
      capability_applicability: 'required',
      routing_source: 'parity-map',
    })
  })

  it('carries the evidence-reuse marker, so a carried-forward run is never read as a full one', () => {
    const report = buildRunReport(baseArgs({
      runJson: {
        ...RUN_JSON,
        evidence_reused_from: '20260727T111947Z-b9510658',
        evidence_reuse: { source_run_id: '20260727T111947Z-b9510658', families_reused: ['jira'], families_refetched: ['figma'], files: [] },
      },
    }))

    expect(report.run.provenance.evidence_reused_from).toBe('20260727T111947Z-b9510658')
    expect(report.run.provenance.evidence_reuse.families_reused).toEqual(['jira'])
  })

  it('reports an unstamped run as nulls, never as a guess', () => {
    const report = buildRunReport(baseArgs({ runJson: { started_at: T0 } }))

    expect(report.run.provenance).toMatchObject({
      feature_type: null,
      legacy_reference: null,
      capability_applicability: null,
      routing_source: null,
      evidence_reused_from: null,
      evidence_reuse: null,
    })
  })

  it('fingerprints the generator, and falls back to the unknown sentinel for an unstamped run', () => {
    const stamped = buildRunReport(baseArgs())
    const unstamped = buildRunReport(baseArgs({ runJson: { started_at: T0, finalized_at: T1 } }))

    expect(stamped.run.fingerprint).toMatch(/^[0-9a-f]{12}$/)
    expect(unstamped.run.fingerprint).toBe(UNKNOWN_FINGERPRINT)
  })

  it('reports the newest activity across both channels', () => {
    const report = buildRunReport(baseArgs())

    expect(report.run.last_activity_at).toBe(T1)
  })
})

const COMPILED_WIKI = Object.freeze({
  status: 'compiled',
  reason: null,
  error: null,
  article_title: 'Library SQL View Save Plan Recovery',
  article_sha256: '87645208023b517cf049c5e6ea5a1201f41718d91fab91aaff55c147986a8a12',
  article_snapshot_path: 'context/wiki_article_BCIN-9122.md',
  canonical_article_path: '/repo/knowledge/operational/library-sql-view-save-plan-recovery-BCIN-9122.md',
  recovered_from_legacy_pending: true,
})

describe('buildRunReport — wiki generation', () => {
  it('projects structured wiki_generation without article body bytes', () => {
    const report = buildRunReport(baseArgs({
      runJson: {
        ...RUN_JSON,
        wiki_generation: { ...COMPILED_WIKI, article_body: '# SECRET ARTICLE BODY\n' },
      },
    }))

    expect(report.run.wiki_generation).toMatchObject({
      status: 'compiled',
      article_title: COMPILED_WIKI.article_title,
      article_sha256: COMPILED_WIKI.article_sha256,
      article_snapshot_path: COMPILED_WIKI.article_snapshot_path,
      canonical_article_path: COMPILED_WIKI.canonical_article_path,
      recovered_from_legacy_pending: true,
    })
    expect(report.run.wiki_generation).not.toHaveProperty('article_body')
    expect(JSON.stringify(report.run.wiki_generation)).not.toContain('SECRET ARTICLE BODY')
  })

  it('maps legacy pending fields to structured pending state', () => {
    const report = buildRunReport(baseArgs({
      runJson: {
        ...RUN_JSON,
        wiki_pending_llm_output_file: '/tmp/llm_compile_output.md',
        wiki_pending_manifest_path: '/tmp/spawn_manifest_compile.json',
      },
    }))

    expect(report.run.wiki_generation).toMatchObject({ status: 'pending' })
    expect(report.run.wiki_generation.article_snapshot_path).toBeNull()
  })

  it('maps a legacy compiled article path to compiled state with an informational canonical path', () => {
    const canonical = '/repo/knowledge/operational/library-sql-view.md'
    const report = buildRunReport(baseArgs({
      runJson: { ...RUN_JSON, wiki_compiled_article_path: canonical },
    }))

    expect(report.run.wiki_generation).toMatchObject({
      status: 'compiled',
      canonical_article_path: canonical,
      article_snapshot_path: null,
    })
  })

  it('drops an escaping snapshot path so only a run-relative snapshot is openable', () => {
    const report = buildRunReport(baseArgs({
      runJson: {
        ...RUN_JSON,
        wiki_generation: {
          ...COMPILED_WIKI,
          article_snapshot_path: '../knowledge/operational/escape.md',
        },
      },
    }))

    expect(report.run.wiki_generation.article_snapshot_path).toBeNull()
    expect(report.run.wiki_generation.canonical_article_path).toBe(COMPILED_WIKI.canonical_article_path)
  })

  it('projects a skipped reason', () => {
    const report = buildRunReport(baseArgs({
      runJson: {
        ...RUN_JSON,
        wiki_generation: { status: 'skipped', reason: 'article_already_current: lessons-BCIN-1' },
      },
    }))

    expect(report.run.wiki_generation).toMatchObject({
      status: 'skipped',
      reason: 'article_already_current: lessons-BCIN-1',
    })
  })

  it('sanitizes a failed error and keeps the retry instruction', () => {
    const retry = 'node skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs phase7 BCIN-9122 <runDir>'
    const report = buildRunReport(baseArgs({
      runJson: {
        ...RUN_JSON,
        wiki_generation: {
          status: 'failed',
          reason: retry,
          error: 'Request failed config={"headers":{"Authorization":"Bearer SENTINEL_APP_SECRET"}}',
        },
      },
    }))

    expect(report.run.wiki_generation.status).toBe('failed')
    expect(report.run.wiki_generation.reason).toBe(retry)
    expect(report.run.wiki_generation.error).toBeTruthy()
    expect(report.run.wiki_generation.error).not.toMatch(/Authorization|SENTINEL_APP_SECRET|config=/)
  })

  it('omits not_started wiki generation rather than inventing a lifecycle', () => {
    const report = buildRunReport(baseArgs({
      runJson: { ...RUN_JSON, wiki_generation: { status: 'not_started' } },
    }))

    expect(report.run.wiki_generation).toBeNull()
    expect(buildRunReport(baseArgs()).run.wiki_generation).toBeNull()
  })
})

describe('buildRunReport — relocated artifact lineage', () => {
  it('keeps the rejected destination and does not report the relocated source missing', () => {
    const path = '/runs/x/context/review_delta_BCIN-8194_phase5a_r1.md'
    const relocatedTo = `${path}.rejected-20260804_160841Z`
    const report = buildRunReport(baseArgs({
      traceRecords: [
        stage('phase0', 'open'),
        stage('phase0', 'close'),
        buildIoRecord({ stage: 'phase0', attempt: 1, timestamp: T0, direction: 'out', path, declared: true, present: false }),
        buildIoRecord({ stage: 'phase0', attempt: 1, timestamp: T0, direction: 'out', path, declared: true, present: false, relocatedTo }),
        buildIoRecord({ stage: 'phase0', attempt: 1, timestamp: T1, direction: 'out', path, declared: true, present: false }),
        buildIoRecord({ stage: 'phase0', attempt: 1, timestamp: T1, direction: 'out', path: relocatedTo, declared: true, present: true }),
      ],
    }))

    expect(report.artifacts.find((row) => row.path === path)).toMatchObject({
      relocated_to: relocatedTo, missing: false,
    })
    expect(report.completeness.violations.filter((row) => row.type === 'missing_declared_artifact')).toEqual([])
  })
})

describe('buildRunReport — sections', () => {
  const report = buildRunReport(baseArgs({
    costEvents: [costOpen('phase0'), costEnd('phase0'), costOpen('phase1')],
    traceRecords: [
      stage('phase0', 'open'), stage('phase0', 'close'),
      stage('phase1', 'open'),
      buildStepRecord({ stage: 'phase0', attempt: 1, timestamp: T0, name: 'confluence_page_title', status: 'skipped', reason: 'no_seed_url: absent' }),
      buildIoRecord({ stage: 'phase0', attempt: 1, timestamp: T0, direction: 'out', path: '/runs/x/a.md', declared: true, present: true, bytes: 12, sha256: 'ff' }),
      buildLlmDispatch({ stage: 'phase1', attempt: 1, timestamp: T0, callId: 'phase1::1::a::o.md', agentId: 'a', outputPath: '/o.md' }),
    ],
  }))

  it('renders every pipeline phase, including the one that never ran', () => {
    expect(report.stages.map((row) => [row.stage, row.outcome]))
      .toEqual([['phase0', 'closed'], ['phase1', 'paused'], ['phase7', 'not_run']])
  })

  it('carries the artifact ledger as paths and hashes, never bodies', () => {
    expect(report.artifacts).toEqual([expect.objectContaining({ path: '/runs/x/a.md', bytes: 12, sha256: 'ff' })])
  })

  it('carries folded llm calls, one per call_id', () => {
    expect(report.llm_calls).toHaveLength(1)
    expect(report.llm_calls[0]).toMatchObject({ call_id: 'phase1::1::a::o.md', lifecycle: 'dispatched' })
  })

  it('groups the error analysis by path, not by status', () => {
    expect(report.errors.steps_by_path).toEqual([expect.objectContaining({
      step: 'confluence_page_title', status: 'skipped', outcome_code: 'no_seed_url', count: 1,
    })])
  })

  it('renders every metric id, each with a reason when it is unmeasurable', () => {
    for (const [id, field] of Object.entries(report.metrics)) {
      expect(field, id).toHaveProperty('measurable')
      if (field.measurable === false) expect(field.reason, id).toBeTruthy()
    }
    expect(Object.keys(report.metrics).length).toBeGreaterThan(10)
  })

  it('passes a spawning phase with an open and no close, because that is a pause', () => {
    expect(report.completeness).toMatchObject({ verdict: 'pass', evaluated: true, violations: [] })
  })
})

describe('buildRunReport — mid-flight and abandoned runs are first class', () => {
  const unfinalized = { ...RUN_JSON, finalized_at: null }

  it('classifies a fresh tail as in_progress and returns not_yet_evaluated, never violations', () => {
    const report = buildRunReport(baseArgs({
      runJson: unfinalized,
      traceRecords: [],
      generatedAt: '2026-07-24T09:00:00.000Z',
    }))

    expect(report.run.status).toBe('in_progress')
    expect(report.completeness).toMatchObject({ verdict: 'not_yet_evaluated', violations: [] })
  })

  it('classifies a months-old tail as abandoned and DOES report its violations', () => {
    const report = buildRunReport(baseArgs({ runJson: unfinalized, traceRecords: [], generatedAt: '2026-10-01T00:00:00.000Z' }))

    expect(report.run.status).toBe('abandoned')
    expect(report.completeness.verdict).toBe('fail')
    expect(report.completeness.violations.map((violation) => violation.type)).toEqual(['untraced_stage'])
  })

  it('renders wall clock unmeasurable rather than zero for a run that never finalized', () => {
    const report = buildRunReport(baseArgs({ runJson: unfinalized, generatedAt: '2026-07-24T09:00:00.000Z' }))

    expect(isUnmeasurable(report.metrics.wall_clock_ms)).toBe(true)
  })
})

describe('buildRunReport — trace health', () => {
  it('carries trace health forward and raises the matching violations', () => {
    const report = buildRunReport(baseArgs({
      traceHealth: { linesTotal: 9, unparsableLines: 1, writeFailures: [{ reason: 'EACCES', at: T0 }] },
    }))

    expect(report.trace_health).toEqual({ lines_total: 9, unparsable_lines: 1, write_failures: [{ reason: 'EACCES', at: T0 }] })
    expect(report.completeness.violations.map((violation) => violation.type))
      .toEqual(['trace_write_loss', 'unparsable_trace_line'])
  })

  it('defaults trace health to a fully-measured zero when none is supplied', () => {
    expect(buildRunReport(baseArgs()).trace_health).toEqual({ lines_total: 0, unparsable_lines: 0, write_failures: [] })
  })
})

describe('buildRunReport — explanatory workflow state', () => {
  it('qualifies absent task-owned fields when task.json could not be read', () => {
    const failure = { path: '/run/task.json', reason: 'not parsable JSON' }
    const report = buildRunReport(baseArgs({ taskJson: null, taskStateReadFailure: failure }))

    expect(report.run.task_state_read_failure).toEqual(failure)
  })

  it('projects task/run diagnostics and redacts non-allowlisted flag values', () => {
    const report = buildRunReport(baseArgs({
      runJson: {
        ...RUN_JSON,
        flags: ['--as-of', '--exclude-defects', '--figma-url', '--dry-run'],
        advisories: [{ phaseId: 'phase6', validator: 'journey-type', message: 'manual evidence remains' }],
        priority_budget_diagnostic: { candidate_count: 122, compressed_count: 119, band: 'pass', budget: 147 },
      },
      taskJson: {
        updated_at: '2026-07-24T08:46:18.000Z',
        current_phase: 'phase_6_quality_refactor',
        provisional: [{ kind: 'figma-pending', created_at: T0 }],
        backtest: { as_of: '2026-07-19', exclude_defects: true },
      },
    }))

    expect(report.run.provisional).toEqual({ fired: true, markers: [{ kind: 'figma-pending', created_at: T0 }] })
    expect(report.run.flag_values).toEqual([
      { flag: '--as-of', value: '2026-07-19' },
      { flag: '--exclude-defects', value: true },
      { flag: '--figma-url', value: '[redacted]' },
      { flag: '--dry-run', value: true },
    ])
    expect(report.run.priority_budget_diagnostic).toMatchObject({ candidate_count: 122, compressed_count: 119 })
    expect(report.run.advisories).toHaveLength(1)
    expect(JSON.stringify(report.run)).not.toContain('token=')
  })

  it('prefers a newer terminal trace over a stale task current phase', () => {
    const terminal = buildStageRecord({
      stage: 'phase7', attempt: 1, timestamp: '2026-07-24T08:46:20.000Z', lifecycle: 'fail', error: 'phase-7 refuses promotion',
    })
    const report = buildRunReport(baseArgs({
      taskJson: { updated_at: '2026-07-24T08:46:18.000Z', current_phase: 'phase_6_quality_refactor' },
      traceRecords: [...baseArgs().traceRecords, terminal],
    }))

    expect(report.run.phase_state).toEqual({
      task_current_phase: 'phase_6_quality_refactor',
      effective_phase: 'phase7',
      source: 'terminal_trace',
      terminal_trace: {
        stage: 'phase7', attempt: 1, lifecycle: 'fail', ts: '2026-07-24T08:46:20.000Z', error: 'phase-7 refuses promotion',
      },
    })
  })

  it('keeps a newer task phase when the last terminal trace is older', () => {
    const report = buildRunReport(baseArgs({
      taskJson: { updated_at: '2026-07-24T08:46:21.000Z', current_phase: 'phase_7_finalization' },
    }))

    expect(report.run.phase_state).toMatchObject({
      task_current_phase: 'phase_7_finalization', effective_phase: 'phase_7_finalization', source: 'task_state',
    })
  })
})

describe('buildRunReport — determinism', () => {
  it('is byte-identical across two builds from the same input', () => {
    const args = baseArgs({
      costEvents: [costOpen('phase1'), costOpen('phase0'), costEnd('phase0')],
      traceRecords: [stage('phase1', 'open'), stage('phase0', 'close'), stage('phase0', 'open')],
    })

    expect(JSON.stringify(buildRunReport(args))).toBe(JSON.stringify(buildRunReport(args)))
  })

  it('does not depend on the ORDER records arrived in', () => {
    const forward = buildRunReport(baseArgs({
      costEvents: [costOpen('phase0'), costEnd('phase0'), costOpen('phase1')],
      traceRecords: [stage('phase0', 'open'), stage('phase0', 'close'), stage('phase1', 'open')],
    }))
    const shuffled = buildRunReport(baseArgs({
      costEvents: [costOpen('phase1'), costEnd('phase0'), costOpen('phase0')],
      traceRecords: [stage('phase1', 'open'), stage('phase0', 'close'), stage('phase0', 'open')],
    }))

    expect(JSON.stringify(shuffled.stages)).toBe(JSON.stringify(forward.stages))
    expect(JSON.stringify(shuffled.completeness)).toBe(JSON.stringify(forward.completeness))
  })

  it('reads no clock of its own — the generation time is a parameter', () => {
    const withoutStamp = buildRunReport(baseArgs({ generatedAt: null }))

    expect(withoutStamp.generated_at).toBeNull()
  })

  it('does not throw on an empty run directory worth of input', () => {
    const empty = buildRunReport({ pipeline: PIPELINE, generatedAt: GENERATED_AT })

    expect(empty.run.status).toBe('abandoned')
    expect(empty.stages).toHaveLength(3)
    expect(empty.completeness.violations).toEqual([])
  })
})
