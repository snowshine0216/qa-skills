import { describe, expect, it } from 'vitest'
import { verifyPilotTrace } from '../verifyPilotTrace.mjs'
import { TRACE_PIPELINE } from '../lib/run-context/stagePipeline.mjs'

const artifact = (present = true) => ({ present, missing: !present })

const phase = (stage, overrides = {}) => ({
  stage,
  ran: true,
  disposition: 'closed',
  invocation: { measurable: true, params: [{ key: 'stage', value: stage }] },
  prompts: [],
  agent_outputs: [],
  llm_calls: [],
  artifacts: { in: [artifact()], out: [artifact()] },
  gate: null,
  ...overrides,
})

const fixture = () => ({
  detail: {
    run: {
      status: 'finalized',
      version: '1.2.3',
      git_sha: 'abc123',
      operator_request: { measurable: true, text: 'Run P0 only' },
    },
    trace_health: { unparsable_lines: 0, write_failures: [] },
    completeness: { verdict: 'pass', violations: [] },
    errors: { steps_by_path: [] },
    phases: TRACE_PIPELINE.map(({ stage }) => stage === 'execution'
      ? phase('execution', {
        prompts: [{ prompt_path: '/run/scenarios/c0/result.json.prompt.txt' }],
        agent_outputs: [{ output_path: '/run/scenarios/c0/result.json' }],
        llm_calls: [{ lifecycle: 'completed', prompt_path: '/run/scenarios/c0/result.json.prompt.txt', output_path: '/run/scenarios/c0/result.json' }],
      })
      : phase(stage, ['review', 'user_plan_approval'].includes(stage)
        ? { artifacts: { in: [artifact()], out: [artifact(false)] }, totals: { gates_pass: 1 } }
        : {})),
  },
  scope: {
    expression: 'priority:P0',
    selected_priorities: ['P0'],
    selected_ids: ['c0'],
  },
  manifest: {
    execution_units: [{ unit_id: 'c0', priority: 'P0' }],
  },
  events: [
    { kind: 'scenario_start', stage: 'execution', scenario_id: 'c0' },
    { kind: 'spawn', stage: 'execution', unit_id: 'c0', subagent: 'qa-scenario-executor' },
  ],
  unitJournal: { events: [{ unit_id: 'c0', status: 'blocked', attempt: 1 }] },
  runUsage: { coverage_status: 'complete', missing_keys: [] },
})

describe('verifyPilotTrace', () => {
  it('accepts a finalized P0-only run with complete phase evidence', () => {
    expect(verifyPilotTrace(fixture())).toEqual([])
  })

  it('rejects a non-P0 frozen scope and a dispatched P1 unit', () => {
    const input = fixture()
    input.scope.selected_priorities = ['P0', 'P1']
    input.manifest.execution_units.push({ unit_id: 'c1', priority: 'P1' })
    const execution = input.detail.phases.find((row) => row.stage === 'execution')
    execution.llm_calls.push({
      lifecycle: 'completed',
      prompt_path: '/run/scenarios/c1/result.json.prompt.txt',
      output_path: '/run/scenarios/c1/result.json',
    })
    input.events.push({ kind: 'scenario_start', stage: 'execution', scenario_id: 'c1' })

    expect(verifyPilotTrace(input)).toEqual(expect.arrayContaining([
      expect.stringMatching(/scope.*P0/i),
      expect.stringMatching(/P1.*dispatched/i),
    ]))
  })

  it('rejects trace loss, incomplete calls, and a run that never finalized', () => {
    const input = fixture()
    input.detail.run.status = 'in_progress'
    input.detail.trace_health.write_failures = [{ reason: 'EACCES' }]
    input.detail.phases.find((row) => row.stage === 'execution').llm_calls[0].prompt_path = null

    expect(verifyPilotTrace(input)).toEqual(expect.arrayContaining([
      expect.stringMatching(/not finalized/i),
      expect.stringMatching(/trace write/i),
      expect.stringMatching(/prompt path/i),
    ]))
  })

  it('rejects a reserved phase that the completed pilot left not-run', () => {
    const input = fixture()
    const index = input.detail.phases.findIndex((row) => row.stage === 'repro_report')
    input.detail.phases[index] = {
      ...input.detail.phases[index],
      ran: false,
      disposition: 'not_run',
      not_run_reason: 'reserved but no lifecycle attempt was recorded',
      invocation: { measurable: false, params: [] },
      artifacts: { in: [], out: [] },
    }

    expect(verifyPilotTrace(input)).toContain('repro_report: finalized pilot phase was not run')
  })

  it('rejects a dashboard projection that omits any reserved phase', () => {
    const input = fixture()
    input.detail.phases = input.detail.phases.filter((row) => row.stage !== 'github_issues')

    expect(verifyPilotTrace(input)).toContain('dashboard omitted reserved phase: github_issues')
  })

  it('rejects an out-of-scope execution event even when no LLM row exists', () => {
    const input = fixture()
    input.manifest.execution_units.push({ unit_id: 'c1', priority: 'P1' })
    input.events.push({ kind: 'scenario_start', stage: 'execution', scenario_id: 'c1' })

    expect(verifyPilotTrace(input)).toContain('P1 unit c1 has execution lifecycle event scenario_start in the P0 pilot')
  })

  it('rejects a journal outcome for a unit outside the frozen scope', () => {
    const input = fixture()
    input.manifest.execution_units.push({ unit_id: 'c1', priority: 'P1' })
    input.unitJournal.events.push({ unit_id: 'c1', status: 'blocked', attempt: 0 })

    expect(verifyPilotTrace(input)).toContain('P1 unit c1 has an execution journal outcome in the P0 pilot')
  })

  it('requires a real output artifact except for explicitly gate-only stages', () => {
    const input = fixture()
    const stage = input.detail.phases.find((row) => row.stage === 'knowledge_save')
    stage.artifacts.out = [artifact(false)]
    stage.totals = { gates_pass: 1 }

    expect(verifyPilotTrace(input)).toContain('knowledge_save: no declared output artifact is present')
  })

  it('does not require an output from a stage explicitly skipped as inapplicable', () => {
    const input = fixture()
    const stage = input.detail.phases.find((row) => row.stage === 'profile_collection')
    stage.invocation.params.push({ key: 'stage_status', value: 'skipped' })
    stage.artifacts.out = [artifact(false)]

    expect(verifyPilotTrace(input)).not.toContain('profile_collection: no declared output artifact is present')
  })

  it.each([
    ['usage_backfill_read_failed', 'read_agent_output_for_usage'],
    ['usage_backfill_write_failed', 'write_usage_sidecar'],
  ])('rejects a retained failed phase step with %s', (outcomeCode, step) => {
    const input = fixture()
    input.detail.phases.find((row) => row.stage === 'dependency_classification').steps = [{
      step, status: 'failed', outcome_code: outcomeCode, count: 1,
      sample_reason: `${outcomeCode}: dep-classifier: EACCES`,
    }]

    expect(verifyPilotTrace(input)).toContain(
      `usage telemetry failed: ${outcomeCode} (${step})`,
    )
  })

  it('rejects the retained detail.errors shape for a usage backfill failure', () => {
    const input = fixture()
    input.detail.errors.steps_by_path.push({
      step: 'read_agent_output_for_usage', status: 'failed',
      outcome_code: 'usage_backfill_read_failed', count: 1,
      sample_reason: 'usage_backfill_read_failed: dep-classifier: ENOENT',
    })

    expect(verifyPilotTrace(input)).toContain(
      'usage telemetry failed: usage_backfill_read_failed (read_agent_output_for_usage)',
    )
  })

  it('rejects missing run usage keys without treating zero totals as the failure', () => {
    const input = fixture()
    input.runUsage = {
      coverage_status: 'partial',
      missing_keys: ['dep-classifier', 'scenario:c0'],
      totals: { total_tokens: 0 },
    }

    expect(verifyPilotTrace(input)).toEqual(expect.arrayContaining([
      'run usage coverage is partial, expected complete',
      'run usage is missing dep-classifier',
      'run usage is missing scenario:c0',
    ]))
  })

  it('does not broadly reject unrelated historical failed steps', () => {
    const input = fixture()
    input.detail.phases.find((row) => row.stage === 'execution').steps = [{
      step: 'close_shared_session', status: 'failed', outcome_code: 'session_close_failed',
      sample_reason: 'session_close_failed: already recovered',
    }]

    expect(verifyPilotTrace(input)).toEqual([])
  })
})
