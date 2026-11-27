// planWrites / applyWrites over real temp folders: the LIVE_RECORD guard, the output/ confinement and idempotency.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { applyWrites, planProblems, planWrites } from '../../lib/backfill/writeIo.mjs'
import { buildSharedRecord } from '../../lib/backfill/sharedRecord.mjs'

const HOST = 'defect-verify/BCVE-1/r1'
const record = (extra = {}) => buildSharedRecord({
  skill: 'defect-verify', runtime: 'claude', sessionId: 's9', part: 'g1', taskId: 'shared_session:claude:s9', hostRunDir: HOST,
  runDirs: [HOST, 'defect-verify/BCVE-2/r1'], usd: 6.5, tokens: 100, model: 'claude-opus-5-5',
  startedAt: '2026-11-21T02:00:00.000Z', endedAt: '2026-11-21T03:00:00.000Z', from: 'run-cost:claude:s9:x', ...extra,
})
const buildSharedRecordWith = (evidence, extra = {}) => ({ ...record(extra), evidence })
const item = (rec = record(), targetRunDir = HOST) => ({ skill: rec.skill, runDir: targetRunDir, kind: 'shared', targetRunDir, record: rec })

describe('planWrites / applyWrites', () => {
  let base, outputRoot
  beforeEach(() => {
    base = mkdtempSync(join(tmpdir(), 'backfill-write-'))
    outputRoot = join(base, 'output')
    mkdirSync(join(outputRoot, HOST), { recursive: true })
  })
  afterEach(() => rmSync(base, { recursive: true, force: true }))

  it('writes a new record once; the second plan says unchanged and writes no versions/', () => {
    const first = planWrites({ outputRoot, items: [item()] })
    expect(first.map((p) => p.status)).toEqual(['write'])
    expect(first[0].target).toMatch(/^defect-verify\/BCVE-1\/r1\/metrics\/shared_session_claude_s9-[0-9a-f]{8}\.json$/)
    expect(applyWrites({ outputRoot, plans: first }).written).toHaveLength(1)
    const second = planWrites({ outputRoot, items: [item()] })
    expect(second.map((p) => p.status)).toEqual(['unchanged'])
    expect(applyWrites({ outputRoot, plans: second })).toEqual({ written: [], error: null })
    expect(existsSync(join(outputRoot, HOST, 'metrics', 'versions'))).toBe(false)
  })

  it('skips a folder that holds a live record of the skill (no context.backfill_from)', () => {
    mkdirSync(join(outputRoot, HOST, 'metrics'))
    const live = { ...record({ taskId: 'defect_verification:BCVE-1:r1' }), task_type: 'verify_batch', llm_cost_source: 'transcript' }
    writeFileSync(join(outputRoot, HOST, 'metrics', 'live.json'), JSON.stringify({ ...live, context: { session_id: 's9' } }))
    const plans = planWrites({ outputRoot, items: [item()] })
    expect(plans.map((p) => p.status)).toEqual(['LIVE_RECORD'])
    expect(applyWrites({ outputRoot, plans }).written).toEqual([])
    expect(readdirSync(join(outputRoot, HOST, 'metrics'))).toEqual(['live.json'])
  })

  it('ignores a live record of another skill in the same folder', () => {
    mkdirSync(join(outputRoot, HOST, 'metrics'))
    writeFileSync(join(outputRoot, HOST, 'metrics', 'other.json'), JSON.stringify({ ...record(), skill: 'qa-test-run', context: {} }))
    expect(planWrites({ outputRoot, items: [item()] }).map((p) => p.status)).toEqual(['write'])
  })

  it('refuses a folder whose metrics/versions resolves outside output/', () => {
    const outside = join(base, 'elsewhere')
    mkdirSync(outside)
    mkdirSync(join(outputRoot, HOST, 'metrics'))
    symlinkSync(outside, join(outputRoot, HOST, 'metrics', 'versions'))
    expect(planWrites({ outputRoot, items: [item()] }).map((p) => p.status)).toEqual(['OUTSIDE_OUTPUT'])
  })

  it('prechecks each record exactly as writeTaskMetrics will (evidence must exist): INVALID with the errors', () => {
    const plans = planWrites({ outputRoot, items: [item(buildSharedRecordWith(['missing.json']))] })
    expect(plans.map((p) => [p.status, p.errors])).toEqual([['INVALID', ['evidence[0]: does not exist in the run folder']]])
  })

  it('turns every status but write and unchanged into a blocking problem naming the target', () => {
    const plans = [{ ...item(), target: 't1', status: 'write' }, { ...item(), target: 't2', status: 'unchanged' },
      { ...item(), target: 't3', status: 'LIVE_RECORD' }, { ...item(), target: 't4', status: 'INVALID', errors: ['e1'] }]
    expect(planProblems(plans)).toEqual([
      { skill: 'defect-verify', runDir: HOST, code: 'LIVE_RECORD', detail: 't3' },
      { skill: 'defect-verify', runDir: HOST, code: 'INVALID', detail: 't4: e1' },
    ])
  })

  it('returns the paths written so far and the error when a write throws midway', () => {
    const other = 'defect-verify/BCVE-2/r1'
    mkdirSync(join(outputRoot, other, 'receipts'), { recursive: true })
    mkdirSync(join(outputRoot, HOST, 'receipts'))
    const second = buildSharedRecordWith(['receipts/'], { taskId: 'shared_session:claude:s8', hostRunDir: other })
    const plans = planWrites({ outputRoot, items: [item(buildSharedRecordWith(['receipts/'])), item(second, other)] })
    rmSync(join(outputRoot, other, 'receipts'), { recursive: true })
    const result = applyWrites({ outputRoot, plans })
    expect(result.written).toEqual([plans[0].target])
    expect(result.error).toMatch(/^shared_session:claude:s8: invalid task metrics record: evidence\[0\]: does not exist/)
  })

  it('refuses a target folder whose real path leaves output/', () => {
    const outside = join(base, 'elsewhere')
    mkdirSync(outside)
    mkdirSync(join(outputRoot, 'defect-verify', 'BCVE-3'), { recursive: true })
    symlinkSync(outside, join(outputRoot, 'defect-verify', 'BCVE-3', 'r1'))
    const plans = planWrites({ outputRoot, items: [item(record(), 'defect-verify/BCVE-3/r1')] })
    expect(plans.map((p) => p.status)).toEqual(['OUTSIDE_OUTPUT'])
    expect(applyWrites({ outputRoot, plans }).written).toEqual([])
    expect(readdirSync(outside)).toEqual([])
  })
})
