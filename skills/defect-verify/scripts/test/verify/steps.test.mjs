import { describe, it, expect } from 'vitest'
import { validateRecord } from '../../../../../lib/run-trace/schema.mjs'
import { STEP_NAMES, parseStepArgs, buildStepTraceRecord } from '../../lib/verify/steps.mjs'

const RUN_DIR = '/m/output/defect-verify/BCVE-1/20261121T0905Z-claude'
const TS = '2026-11-21T09:06:00.000Z'

describe('STEP_NAMES', () => {
  it('is the fixed SPEC list in order', () => {
    expect(STEP_NAMES).toEqual([
      'read-ticket', 'build-inclusion', 'case-list', 'approve-cases', 'browser-confirm',
      'verdict', 'approve-verdict', 'comment', 'apply', 'batch-dispatch',
    ])
  })
})

describe('parseStepArgs', () => {
  it('parses open', () => {
    expect(parseStepArgs([RUN_DIR, 'read-ticket', 'open'])).toEqual({
      step: { runDir: RUN_DIR, name: 'read-ticket', action: 'open', status: 'ok', note: null },
    })
  })
  it('parses close with status and note in any order', () => {
    const parsed = parseStepArgs([RUN_DIR, 'verdict', 'close', '--note', 'no build', '--status', 'skipped'])
    expect(parsed.step).toMatchObject({ action: 'close', status: 'skipped', note: 'no build' })
  })
  it('rejects an unknown step name', () => {
    expect(parseStepArgs([RUN_DIR, 'lunch', 'open']).error).toMatch(/step name/)
  })
  it('rejects an unknown action or status', () => {
    expect(parseStepArgs([RUN_DIR, 'verdict', 'pause']).error).toMatch(/open\|close/)
    expect(parseStepArgs([RUN_DIR, 'verdict', 'close', '--status', 'meh']).error).toMatch(/status/)
  })
  it('rejects a missing run dir or one outside output/defect-verify', () => {
    expect(parseStepArgs([]).error).toMatch(/RUN_DIR/)
    expect(parseStepArgs(['/tmp/elsewhere', 'verdict', 'open']).error).toMatch(/RUN_DIR/)
  })
  it('rejects a flag with no value', () => {
    expect(parseStepArgs([RUN_DIR, 'verdict', 'close', '--note']).error).toMatch(/--note/)
  })
  it('--edit <commentId> (digits) goes with comment open only (P4.3)', () => {
    expect(parseStepArgs([RUN_DIR, 'comment', 'open', '--edit', '30']).step).toMatchObject({ name: 'comment', action: 'open', edit: '30' })
    expect(parseStepArgs([RUN_DIR, 'comment', 'open', '--edit', 'x1']).error).toMatch(/--edit needs a numeric/)
    expect(parseStepArgs([RUN_DIR, 'comment', 'open', '--edit']).error).toMatch(/--edit/)
    expect(parseStepArgs([RUN_DIR, 'comment', 'close', '--edit', '30']).error).toMatch(/--edit is only for comment open/)
    expect(parseStepArgs([RUN_DIR, 'verdict', 'open', '--edit', '30']).error).toMatch(/--edit is only for comment open/)
  })
})

describe('buildStepTraceRecord', () => {
  const build = (over) => buildStepTraceRecord({
    step: { runDir: RUN_DIR, name: 'case-list', action: 'close', status: 'ok', note: null, ...over },
    timestamp: TS,
  })

  it('maps open to a valid open stage record keyed by the run folder name', () => {
    const rec = build({ action: 'open' })
    expect(rec).toEqual({
      schema_version: rec.schema_version,
      kind: 'stage',
      ts: TS,
      run_id: '20261121T0905Z-claude',
      stage: 'case-list',
      attempt: 1,
      lifecycle: 'open',
      reason: null,
      error: null,
    })
    expect(validateRecord(rec)).toEqual([])
  })
  it('maps close ok/failed/skipped to close/fail/skip', () => {
    expect(build({ status: 'ok' }).lifecycle).toBe('close')
    expect(build({ status: 'failed' }).lifecycle).toBe('fail')
    expect(build({ status: 'skipped' }).lifecycle).toBe('skip')
  })
  it('carries the note as the reason', () => {
    expect(build({ status: 'failed', note: 'jira 500' }).reason).toBe('jira 500')
  })
})
