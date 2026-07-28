// X1 — the cross-run phase workbook's PURE row builders.
//
// Decision 9: the builder is a deterministic function over durable records, with
// no LLM anywhere on the path. A workbook whose numbers vary run to run cannot
// support the eval the reserved columns exist for, and the parent plan's
// tag-derivation policy forbids LLM-derived dashboard data outright.
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SHEET_NAMES, EVAL_COLUMNS, buildWorkbook } from '../workbook/rows.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const WORKBOOK_DIR = join(HERE, '..', 'workbook')

// A durable record is a run_report.json verbatim, so these are shaped exactly as
// buildRunReport emits them.
function record({
  skill = 'qa-browser-test', feature = 'BCIN-1', runId = 'run-a',
  stages = [], units = [], calls = [], errors = null, artifacts = [], status = 'finalized', verdict = 'pass',
} = {}) {
  return {
    report_schema_version: 1,
    generated_at: '2026-07-28T12:00:00.000Z',
    run: {
      skill, feature, run_id: runId, run_key: 'k', started_at: '2026-07-28T10:00:00.000Z',
      finalized_at: '2026-07-28T11:00:00.000Z', status, last_activity_at: '2026-07-28T11:00:00.000Z',
      provenance: { version_at_start: '0.15.55.0', git_sha: 'abc', flags: [], feature_type: 'parity' },
      fingerprint: 'fp',
    },
    stages,
    units,
    artifacts,
    llm_calls: calls,
    errors: errors ?? { failed_stages: [], gate_failures: [], steps_by_path: [] },
    metrics: {},
    completeness: { verdict, evaluated: true, reason: null, violations: [] },
    trace_health: { lines_total: 3, unparsable_lines: 0, write_failures: [] },
  }
}

const stageRow = (stage, index, extra = {}) => ({
  gate: stage, stage, index, post_completion: false, ran: false, outcome: 'not_run', attempts: [], ...extra,
})

const ranStage = (stage, index, extra = {}) => stageRow(stage, index, {
  ran: true,
  outcome: 'closed',
  attempts: [{
    attempt: 1, key: `${stage}::1`, outcome: 'closed', traced: true,
    opened_at: '2026-07-28T10:00:00.000Z', ended_at: '2026-07-28T10:30:00.000Z', duration_ms: 1800000,
    steps: { ok: 2, failed: 1, skipped: 0 },
    gates: { pass: 1, fail: 0, not_yet_evaluated: 0 },
    artifacts: { declared_in: 1, declared_out: 2, missing_out: 0 },
    llm_calls: { total: 1, without_output: 0 },
  }],
  ...extra,
})

const sheet = (workbook, name) => workbook.sheets.find((entry) => entry.name === name)
const columnIndex = (workbook, name, column) => sheet(workbook, name).columns.indexOf(column)

describe('buildWorkbook — shape', () => {
  it('emits the six sheets, in order', () => {
    expect(buildWorkbook([]).sheets.map((entry) => entry.name)).toEqual([...SHEET_NAMES])
  })

  it('emits headers even with no records at all', () => {
    for (const entry of buildWorkbook([]).sheets) {
      expect(entry.columns.length).toBeGreaterThan(0)
      expect(entry.rows).toEqual([])
    }
  })
})

describe('Phases — the sheet the workbook exists for', () => {
  it('has a row for every phase of every run, INCLUDING phases that never ran', () => {
    const workbook = buildWorkbook([record({
      stages: [ranStage('init', 0), stageRow('execution', 1), stageRow('repro_report', 2, { post_completion: true })],
    })])

    const phases = sheet(workbook, 'Phases')
    const phase = columnIndex(workbook, 'Phases', 'phase')
    expect(phases.rows.map((row) => row[phase])).toEqual(['init', 'execution', 'repro_report'])

    // A reserved row is the whole point: a phase that never ran is the one thing
    // a "what happened" export built from events alone can never show.
    const ran = columnIndex(workbook, 'Phases', 'ran')
    expect(phases.rows.map((row) => row[ran])).toEqual([true, false, false])
  })

  it('keys each row on (skill, feature, run, phase)', () => {
    const workbook = buildWorkbook([
      record({ skill: 'qa-browser-test', feature: 'BCIN-1', runId: 'run-a', stages: [ranStage('init', 0)] }),
      record({ skill: 'qa-plan-orchestrator', feature: 'BCIN-1', runId: 'run-a', stages: [ranStage('phase0', 0)] }),
    ])

    const phases = sheet(workbook, 'Phases')
    const key = ['skill', 'feature', 'run_id', 'phase'].map((column) => columnIndex(workbook, 'Phases', column))
    const keys = phases.rows.map((row) => key.map((index) => row[index]).join('/'))
    expect(keys).toEqual(['qa-browser-test/BCIN-1/run-a/init', 'qa-plan-orchestrator/BCIN-1/run-a/phase0'])
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('carries the reserved eval columns, empty', () => {
    const workbook = buildWorkbook([record({ stages: [ranStage('init', 0)] })])
    const phases = sheet(workbook, 'Phases')
    for (const column of EVAL_COLUMNS) {
      expect(phases.columns).toContain(column)
      expect(phases.rows[0][columnIndex(workbook, 'Phases', column)]).toBeNull()
    }
  })

  it('the eval columns come last, so populating them never reshapes the sheet', () => {
    const phases = sheet(buildWorkbook([]), 'Phases')
    expect(phases.columns.slice(-EVAL_COLUMNS.length)).toEqual([...EVAL_COLUMNS])
  })

  it('rolls the attempt evidence up onto the phase row', () => {
    const workbook = buildWorkbook([record({ stages: [ranStage('init', 0)] })])
    const at = (column) => sheet(workbook, 'Phases').rows[0][columnIndex(workbook, 'Phases', column)]
    expect(at('attempts')).toBe(1)
    expect(at('steps_failed')).toBe(1)
    expect(at('duration_ms')).toBe(1800000)
    expect(at('outcome')).toBe('closed')
    expect(at('post_completion')).toBe(false)
  })
})

describe('Runs / Units / LLM / Errors / Artifacts', () => {
  it('Runs has one row per record, with both skills present', () => {
    const workbook = buildWorkbook([
      record({ skill: 'qa-browser-test' }),
      record({ skill: 'qa-plan-orchestrator' }),
    ])
    const skill = columnIndex(workbook, 'Runs', 'skill')
    expect(sheet(workbook, 'Runs').rows.map((row) => row[skill])).toEqual(['qa-browser-test', 'qa-plan-orchestrator'])
  })

  it('Units carries the per-unit token source and its unmeasurable reason', () => {
    const workbook = buildWorkbook([record({
      units: [{
        stage: 'execution', unit: 'campaign_x:master', attempt: 1, generation: 2,
        steps: { ok: 2, failed: 0, skipped: 0 },
        llm: {
          agent_name: 'qa-scenario-executor', model: 'claude-opus-4-7', model_source: 'unit_usage_sidecar',
          token_source: 'estimator_skipped',
          tokens: { value: null, measurable: false, reason: 'the unit usage sidecar records tokens_source=estimator_skipped' },
        },
      }],
    })])

    const at = (column) => sheet(workbook, 'Units').rows[0][columnIndex(workbook, 'Units', column)]
    expect(at('unit')).toBe('campaign_x:master')
    expect(at('generation')).toBe(2)
    expect(at('token_source')).toBe('estimator_skipped')
    // A blank cell would read as zero tokens. The reason is what makes the gap
    // legible in a spreadsheet, where there is no room for a nested object.
    expect(at('tokens_input')).toBeNull()
    expect(at('tokens_unmeasurable_reason')).toContain('estimator_skipped')
  })

  it('Units flattens a measured token count into numbers', () => {
    const workbook = buildWorkbook([record({
      units: [{
        stage: 'execution', unit: 'u1', attempt: 1, generation: 1, steps: { ok: 1, failed: 0, skipped: 0 },
        llm: { tokens: { value: { input: 10, output: 5, cache_read: 1, cache_creation: 2 }, measurable: true, reason: null } },
      }],
    })])
    const at = (column) => sheet(workbook, 'Units').rows[0][columnIndex(workbook, 'Units', column)]
    expect([at('tokens_input'), at('tokens_output'), at('tokens_cache_read'), at('tokens_cache_creation')]).toEqual([10, 5, 1, 2])
    expect(at('tokens_unmeasurable_reason')).toBeNull()
  })

  it('Errors folds the three error shapes plus completeness violations into one sheet', () => {
    const workbook = buildWorkbook([{
      ...record({
        errors: {
          failed_stages: [{ stage: 'execution', attempt: 1, key: 'execution::1', ts: null, error: 'Error: boom' }],
          gate_failures: [{ stage: 'review', attempt: 1, key: 'review::1', gate: 'coverage', ts: null, violations: ['a'] }],
          steps_by_path: [{ step: 'close_shared_session', status: 'failed', outcome_code: 'session_close_failed', count: 3, stages: ['execution::1'], sample_reason: 'session_close_failed: EACCES' }],
        },
      }),
      completeness: {
        verdict: 'fail',
        evaluated: true,
        reason: null,
        violations: [{ type: 'untraced_stage', gate: 'init', stage: 'init', attempt: 1, index: 0, detail: 'no stage record' }],
      },
    }])

    const kind = columnIndex(workbook, 'Errors', 'kind')
    expect(sheet(workbook, 'Errors').rows.map((row) => row[kind]))
      .toEqual(['failed_stage', 'gate_failure', 'step', 'completeness_violation'])
  })

  it('Artifacts reports declared outputs that never landed', () => {
    const workbook = buildWorkbook([record({
      artifacts: [{ path: '/runs/x/final_report.md', declared: true, present: false, bytes: null, sha256: null, directions: ['out'], missing: true, touched_by: [{ key: 'final_report::1', direction: 'out', ts: null }] }],
    })])
    const at = (column) => sheet(workbook, 'Artifacts').rows[0][columnIndex(workbook, 'Artifacts', column)]
    expect(at('missing')).toBe(true)
    expect(at('bytes')).toBeNull()
  })

  it('LLM has one row per folded call', () => {
    const workbook = buildWorkbook([record({
      calls: [{
        call_id: 'execution::1::unit::u1::1', stage: 'execution', attempt: 1, unit: 'u1', lifecycle: 'completed',
        agent_name: 'qa-scenario-executor', model: 'm', model_source: 'unit_usage_sidecar', token_source: 'reported',
        tokens: { value: { input: 1, output: 2 }, measurable: true, reason: null }, duration_ms: 5,
      }],
    })])
    expect(sheet(workbook, 'LLM').rows).toHaveLength(1)
  })
})

describe('buildWorkbook — determinism and refusals', () => {
  const records = [
    record({ skill: 'qa-plan-orchestrator', feature: 'BCIN-2', runId: 'run-z', stages: [ranStage('phase0', 0)] }),
    record({ skill: 'qa-browser-test', feature: 'BCIN-1', runId: 'run-a', stages: [ranStage('init', 0)] }),
  ]

  it('same records, byte-identical rows twice', () => {
    expect(JSON.stringify(buildWorkbook(records))).toBe(JSON.stringify(buildWorkbook(records)))
  })

  it('orders rows by (skill, feature, run), not by input order', () => {
    const skill = columnIndex(buildWorkbook(records), 'Runs', 'skill')
    expect(sheet(buildWorkbook(records), 'Runs').rows.map((row) => row[skill]))
      .toEqual(['qa-browser-test', 'qa-plan-orchestrator'])
    // Reversing the input must not reorder the output.
    expect(JSON.stringify(buildWorkbook([...records].reverse()))).toBe(JSON.stringify(buildWorkbook(records)))
  })

  it('drops a record with no run identity rather than emitting half of it', () => {
    const workbook = buildWorkbook([{ ...record(), run: null }, record()])
    expect(sheet(workbook, 'Runs').rows).toHaveLength(1)
    // Every sheet agrees it is absent — a half-present run is the failure mode
    // this refusal exists for.
    for (const entry of workbook.sheets) {
      expect(entry.rows.every((row) => row[0] !== null && row[0] !== undefined)).toBe(true)
    }
  })

  it('tolerates a record missing whole sections', () => {
    const workbook = buildWorkbook([{ run: { skill: 's', feature: 'f', run_id: 'r' } }])
    expect(sheet(workbook, 'Runs').rows).toHaveLength(1)
    expect(sheet(workbook, 'Phases').rows).toEqual([])
  })
})

describe('no LLM on the workbook path', () => {
  it('no workbook module imports an LLM client or an agent-spawning module', () => {
    for (const name of readdirSync(WORKBOOK_DIR).filter((file) => file.endsWith('.mjs'))) {
      const source = readFileSync(join(WORKBOOK_DIR, name), 'utf8')
      expect(source, `${name}`).not.toMatch(/spawnAgents|runSubagent|anthropic|openai/i)
    }
  })
})
