// B2 — the reducer half of the unit grain: group by (stage, unit).
//
// A qa-browser-test `execution` stage is ONE stage row and dozens of units, so
// without this the report's most expensive section is also its least specific.
import { describe, it, expect } from 'vitest'
import { rollupUnits } from '../stageRollup.mjs'
import { buildRunReport } from '../report.mjs'

const step = (stage, unit, name, status, extra = {}) => ({
  schema_version: 1, kind: 'step', ts: '2026-07-28T00:00:00.000Z',
  run_id: 'r', stage, attempt: 1, name, status, reason: null, unit, ...extra,
})

const llm = (stage, unit, extra = {}) => ({
  schema_version: 1, kind: 'llm', ts: '2026-07-28T00:01:00.000Z',
  run_id: 'r', stage, attempt: 1, call_id: `execution::1::unit::${unit}::1`,
  lifecycle: 'completed', unit, agent_name: 'qa-scenario-executor',
  model: 'claude-opus-4-7', model_source: 'unit_usage_sidecar',
  tokens: { value: { input: 10, output: 5 }, measurable: true, reason: null },
  token_source: 'estimated_chars_div_4', ...extra,
})

describe('rollupUnits', () => {
  it('is empty when nothing carries a unit', () => {
    expect(rollupUnits({ traceRecords: [step('execution', null, 'x', 'ok')] })).toEqual([])
    expect(rollupUnits({})).toEqual([])
  })

  it('emits one row per (stage, unit), in first-seen order', () => {
    const rows = rollupUnits({
      traceRecords: [
        step('execution', 'u2', 'unit_dispatch', 'ok'),
        step('execution', 'u1', 'unit_dispatch', 'ok'),
        step('object_creation', 'u1', 'unit_dispatch', 'ok'),
      ],
    })
    expect(rows.map((row) => `${row.stage}/${row.unit}`)).toEqual(['execution/u2', 'execution/u1', 'object_creation/u1'])
  })

  // Same unit id under two stages is two different pieces of work — an object
  // named `u1` and a scenario named `u1` are unrelated — so the key is the pair.
  it('keeps the same unit id under two stages apart', () => {
    const rows = rollupUnits({
      traceRecords: [step('execution', 'u1', 'a', 'ok'), step('object_creation', 'u1', 'b', 'ok')],
    })
    expect(rows).toHaveLength(2)
  })

  it('counts each step status', () => {
    const [row] = rollupUnits({
      traceRecords: [
        step('execution', 'u1', 'unit_dispatch', 'ok'),
        step('execution', 'u1', 'unit_commit', 'ok'),
        step('execution', 'u1', 'screenshot_audit', 'failed', { reason: 'boom' }),
      ],
    })
    expect(row.steps).toEqual({ ok: 2, failed: 1, skipped: 0, halted: 0 })
  })

  it('attaches the unit’s folded llm call', () => {
    const [row] = rollupUnits({ traceRecords: [step('execution', 'u1', 'unit_commit', 'ok'), llm('execution', 'u1')] })
    expect(row.llm).toMatchObject({
      agent_name: 'qa-scenario-executor',
      model: { value: 'claude-opus-4-7', measurable: true, reason: null },
      token_source: 'estimated_chars_div_4',
    })
  })

  it('leaves llm null for a unit that was dispatched and never came back', () => {
    const [row] = rollupUnits({ traceRecords: [step('execution', 'u1', 'unit_dispatch', 'ok')] })
    expect(row.llm).toBeNull()
  })

  it('carries the generation the unit ran at', () => {
    const [row] = rollupUnits({ traceRecords: [step('execution', 'u1', 'unit_dispatch', 'ok', { unit_generation: 3 })] })
    expect(row.generation).toBe(3)
  })

  it('is pure — same records, same rows twice', () => {
    const records = [step('execution', 'u1', 'unit_dispatch', 'ok'), llm('execution', 'u1')]
    expect(JSON.stringify(rollupUnits({ traceRecords: records })))
      .toBe(JSON.stringify(rollupUnits({ traceRecords: records })))
  })
})

describe('buildRunReport — units section', () => {
  it('carries the unit rows', () => {
    const report = buildRunReport({
      pipeline: [{ gate: 'execution', stage: 'execution', index: 0 }],
      traceRecords: [step('execution', 'u1', 'unit_dispatch', 'ok'), llm('execution', 'u1')],
      generatedAt: '2026-07-28T00:02:00.000Z',
    })
    expect(report.units).toHaveLength(1)
    expect(report.units[0].unit).toBe('u1')
  })

  it('is an empty array, never absent, for a run with no units', () => {
    const report = buildRunReport({ pipeline: [], generatedAt: '2026-07-28T00:02:00.000Z' })
    expect(report.units).toEqual([])
  })
})
