import { describe, expect, it } from 'vitest'
import { buildRunDetail } from '../dashboard/viewModel.mjs'

const ROUTING = `HALT_ROUTING_UNCONFIRMED
PHASE: phase2_5
FEATURE: BCVE-8232
REASON: this feature has no complete decided answer, so the coverage spine cannot be resolved.
NEXT_ACTION: re-run with --feature-type "<declaration>", then --resume.`

const attempt = (n, over = {}) => ({
  attempt: n,
  key: `${over.stage ?? 'phase2_5'}::${n}`,
  outcome: 'closed',
  traced: true,
  opened_at: `2026-08-19T0${n}:00:00.000Z`,
  ended_at: `2026-08-19T0${n}:30:00.000Z`,
  duration_ms: 1800000,
  steps: { ok: 0, failed: 0, skipped: 0 },
  gates: { pass: 0, fail: 0, not_yet_evaluated: 0 },
  artifacts: { declared_in: 0, declared_out: 0, missing_out: 0 },
  llm_calls: { total: 0, without_output: 0 },
  ...over,
})

const phase2_5 = (attempts, outcome) => ({
  gate: 'phase_2_5_coverage_spine',
  stage: 'phase2_5',
  index: 0,
  post_completion: false,
  ran: true,
  outcome,
  attempts,
})

const haltErrors = ({ error = ROUTING, status = 'failed', key = 'phase2_5::1' } = {}) => ({
  failed_stages: [
    { stage: 'phase2_5', attempt: 1, key, ts: '2026-08-19T06:02:26.000Z', error },
  ],
  gate_failures: [],
  steps_by_path: [{
    step: 'phase_halt',
    status,
    outcome_code: null,
    count: 1,
    stages: [key],
    sample_reason: error,
    occurrences: [{ stage: 'phase2_5', attempt: 1, key, reason: error }],
  }],
})

const reportOf = ({ status = 'blocked', stages, errors, decision_chain = undefined } = {}) => ({
  report_schema_version: 1,
  generated_at: '2026-08-19T09:00:00.000Z',
  run: {
    skill: 'qa-plan-orchestrator',
    feature: 'BCVE-8232',
    run_id: '20260819T090000Z-test',
    status,
    provenance: { version_at_start: '0.1.0', git_sha: 'deadbeef', flags: [] },
    ...(decision_chain === undefined ? {} : { decision_chain }),
  },
  stages,
  units: [],
  artifacts: [],
  llm_calls: [],
  errors,
  metrics: {},
  completeness: { verdict: 'not_yet_evaluated', evaluated: false, reason: null, violations: [] },
  trace_health: { lines_total: 4, unparsable_lines: 0, write_failures: [] },
})

const phaseOf = (detail, stage) => detail.phases.find((row) => row.stage === stage)

describe('operator-ask halt projection', () => {
  it('renders a waiting operator-ask as halted, not as a recorded failure', () => {
    const detail = buildRunDetail({
      report: reportOf({
        status: 'blocked',
        stages: [phase2_5([
          attempt(1, { stage: 'phase2_5', outcome: 'failed', steps: { ok: 0, failed: 1, skipped: 0 } }),
        ], 'failed')],
        errors: haltErrors(),
      }),
    })
    const phase = phaseOf(detail, 'phase2_5')
    expect(phase.disposition).toBe('halted')
    expect(phase.is_failure).toBe(false)
    expect(phase.totals.errors_recorded).toBe(0)
    expect(phase.attempts[0].failures).toEqual([])
    expect(phase.steps[0].status).toBe('halted')
    expect(phase.disposition_label).toMatch(/waiting for an operator answer/)
  })

  it('treats a later clean close after an operator-ask as closed_clean, not recovered', () => {
    const chain = [
      { event: 'asked', phase_id: 'phase2_5', ts: '2026-08-19T06:02:26.000Z', reason: ROUTING },
      {
        event: 'answered', ts: '2026-08-19T06:26:00.000Z', feature_type: 'parity-port',
        capability_applicability: 'required', legacy_reference: 'BI Web', source: 'declaration',
      },
    ]
    const detail = buildRunDetail({
      report: reportOf({
        status: 'in_progress',
        decision_chain: chain,
        stages: [phase2_5([
          attempt(1, { stage: 'phase2_5', outcome: 'failed', steps: { ok: 0, failed: 1, skipped: 0 } }),
          attempt(2, { stage: 'phase2_5', outcome: 'closed', steps: { ok: 1, failed: 0, skipped: 0 } }),
        ], 'closed')],
        errors: haltErrors(),
      }),
    })
    const phase = phaseOf(detail, 'phase2_5')
    expect(phase.disposition).toBe('closed_clean')
    expect(phase.disposition).not.toBe('closed_recovered')
    expect(phase.is_failure).toBe(false)
    expect(phase.totals.errors_recorded).toBe(0)
    expect(phase.attempts[0].failures).toEqual([])
    expect(detail.run.decision_chain).toEqual(chain)
  })

  // Failed only when the question is still unanswered at abandon.
  // Waiting statuses (in_progress / blocked / qpo_halted) stay halted.
  it('marks an unanswered operator-ask failed only when the run itself has failed', () => {
    const stages = [phase2_5([
      attempt(1, { stage: 'phase2_5', outcome: 'failed', steps: { ok: 0, failed: 1, skipped: 0 } }),
    ], 'failed')]
    const waiting = buildRunDetail({
      report: reportOf({ status: 'qpo_halted', stages, errors: haltErrors() }),
    })
    expect(phaseOf(waiting, 'phase2_5').disposition).toBe('halted')

    const abandoned = buildRunDetail({
      report: reportOf({ status: 'failed', stages, errors: haltErrors() }),
    })
    const phase = phaseOf(abandoned, 'phase2_5')
    expect(phase.disposition).toBe('failed')
    expect(phase.is_failure).toBe(true)
  })

  it('treats a later close after a validator repair-required ask as closed_clean', () => {
    const error = `HALT_REASON: refactor-repair-required
PHASE: phase5b
NEXT_ACTION: Read feedback then --resume.`
    const detail = buildRunDetail({
      report: reportOf({
        status: 'finalized',
        stages: [{
          gate: 'phase_5b_final_validation',
          stage: 'phase5b',
          index: 0,
          post_completion: false,
          ran: true,
          outcome: 'closed',
          attempts: [attempt(1, {
            stage: 'phase5b',
            outcome: 'closed',
            steps: { ok: 6, failed: 0, skipped: 0 },
            gates: { pass: 16, fail: 1, not_yet_evaluated: 0 },
          })],
        }],
        errors: {
          failed_stages: [{
            stage: 'phase5b', attempt: 1, key: 'phase5b::1',
            ts: '2026-08-19T07:10:04.000Z', error,
          }],
          gate_failures: [{
            stage: 'phase5b', attempt: 1, key: 'phase5b::1',
            gate: 'phase5b_executable_steps', ts: '2026-08-19T07:10:04.000Z',
            violations: ['Implementation-heavy wording found in action step'],
          }],
          steps_by_path: [{
            step: 'phase_halt', status: 'failed', outcome_code: null, count: 1,
            stages: ['phase5b::1'], sample_reason: error,
            occurrences: [{ stage: 'phase5b', attempt: 1, key: 'phase5b::1', reason: error }],
          }],
        },
      }),
    })
    const phase = phaseOf(detail, 'phase5b')
    expect(phase.disposition).toBe('closed_clean')
    expect(phase.disposition).not.toBe('closed_with_recorded_errors')
    expect(phase.is_failure).toBe(false)
    expect(phase.totals.errors_recorded).toBe(0)
    expect(phase.attempts[0].had_failures).toBe(false)
  })

  it('keeps a mechanical TypeError phase_halt as failed', () => {
    const error = 'TypeError: webhookUrl is required'
    const detail = buildRunDetail({
      report: reportOf({
        status: 'blocked',
        stages: [phase2_5([
          attempt(1, { stage: 'phase2_5', outcome: 'failed', steps: { ok: 0, failed: 1, skipped: 0 } }),
        ], 'failed')],
        errors: haltErrors({ error }),
      }),
    })
    const phase = phaseOf(detail, 'phase2_5')
    expect(phase.disposition).toBe('failed')
    expect(phase.is_failure).toBe(true)
    expect(phase.steps[0].status).toBe('failed')
    expect(phase.totals.errors_recorded).toBe(1)
    expect(phase.attempts[0].failures).not.toEqual([])
    expect(phase.attempts[0].failures[0].error).toBe(error)
  })

  it('does not hide a mechanical TypeError behind a persisted halted operator-ask', () => {
    const error = 'TypeError: webhookUrl is required'
    const halt = haltErrors({ status: 'halted' })
    const detail = buildRunDetail({
      report: reportOf({
        status: 'in_progress',
        stages: [phase2_5([
          attempt(1, { stage: 'phase2_5', outcome: 'closed', steps: { ok: 0, failed: 1, skipped: 0 } }),
        ], 'closed')],
        errors: {
          failed_stages: halt.failed_stages,
          gate_failures: [],
          steps_by_path: [
            halt.steps_by_path[0],
            {
              step: 'some_tool',
              status: 'failed',
              outcome_code: null,
              count: 1,
              stages: ['phase2_5::1'],
              sample_reason: error,
              occurrences: [{ stage: 'phase2_5', attempt: 1, key: 'phase2_5::1', reason: error }],
            },
          ],
        },
      }),
    })
    const phase = phaseOf(detail, 'phase2_5')
    expect(phase.disposition).not.toBe('closed_clean')
    expect(phase.totals.errors_recorded).toBeGreaterThanOrEqual(1)
    expect(phase.attempts[0].had_failures).toBe(true)
  })
})
