// assembleItems: chosen runs + each skill's built records → the records to write, with blocking problems. Pure.
import { describe, expect, it } from 'vitest'
import { validateTaskMetrics } from '../../../../../lib/task-metrics/validate.mjs'
import { assembleItems, isBlocking } from '../../lib/backfill/assemble.mjs'
import { chooseCosts } from '../../lib/backfill/choose.mjs'
import { groupRuns } from '../../lib/backfill/runs.mjs'
import { syntheticPlanRecord } from '../../lib/backfill/syntheticRound.mjs'
import { indexUsageRows } from '../../lib/backfill/usageIndex.mjs'
import { rowsOfSessions, sid, stampsOf } from './fixtures/ledgerFixture.mjs'

const PLAN = 'qa-test-plan/BCVE-11350'
const planRecord = () => syntheticPlanRecord({ folder: 'BCVE-11350', stage: 'skeleton', endedAt: '2026-11-18T10:00:00.000Z' })

const setup = (sessions, transcripts = new Set()) => {
  const rows = rowsOfSessions(...sessions)
  const input = { runs: groupRuns(stampsOf(rows)), usage: indexUsageRows(rows) }
  return { chosen: chooseCosts({ ...input, transcripts }), ledgerOnly: chooseCosts(input) }
}

const assemble = (ctx, built, skills) => assembleItems({ ...ctx, built: new Map(built), skills })

describe('assembleItems', () => {
  it('overlays the ledger cost on the one record a ledger run built', () => {
    const { items, problems } = assemble(setup([22]), [[PLAN, { records: [planRecord()], problems: [] }]])
    expect(problems).toEqual([])
    expect(items.map((i) => [i.skill, i.runDir, i.kind, i.targetRunDir, i.record.task_id])).toEqual([['qa-test-plan', PLAN, 'ledger', PLAN, 'plan_round:BCVE-11350:r1']])
    expect(items[0].record.llm_cost_usd).toBeCloseTo(3.636, 3)
    expect(validateTaskMetrics(items[0].record)).toEqual([])
  })

  it('reports UNRECORDABLE when a run with its own priced amount builds no record', () => {
    const { items, problems } = assemble(setup([22]), [])
    expect(items).toEqual([])
    expect(problems).toEqual([expect.objectContaining({ runDir: PLAN, code: 'UNRECORDABLE' })])
    expect(problems.every(isBlocking)).toBe(true)
  })

  it('lets verdictless runs paid by a shared unit build nothing: the shared_session record carries the cost', () => {
    const { items, problems } = assemble(setup([21]), [])
    expect(problems).toEqual([])
    expect(items.map((i) => [i.kind, i.record.task_type, i.targetRunDir])).toEqual([['shared', 'shared_session', 'defect-verify/BCED-8036/20261118T0604Z-claude']])
    expect(items[0].record.llm_cost_usd).toBeCloseTo(6.95618, 5)
  })

  it('marks transcript-priced records backfill-owned without touching their cost', () => {
    const ctx = setup([22], new Set([`claude:${sid(22)}`]))
    const built = planRecord()
    const { items, problems } = assemble(ctx, [[PLAN, { records: [built], problems: [] }]])
    expect(problems).toEqual([])
    expect(items[0]).toMatchObject({ kind: 'transcript', record: { llm_cost_usd: built.llm_cost_usd, harness_version: 'unknown' } })
    expect(items[0].record.context).toMatchObject({ backfill_from: 'transcript', backfill_source: 'transcript' })
  })

  it('blocks a ledger run that built several records, an invalid record, and the builder problems', () => {
    const two = assemble(setup([22]), [[PLAN, { records: [planRecord(), planRecord()], problems: [] }]])
    expect(two.problems.map((p) => p.code)).toEqual(['MULTIPLE_RECORDS'])
    const bad = assemble(setup([22]), [[PLAN, { records: [{ ...planRecord(), round_id: '' }], problems: [] }]])
    expect(bad.problems.map((p) => p.code)).toEqual(['INVALID'])
    const own = assemble(setup([22]), [[PLAN, { records: [], problems: [{ code: 'PLAN_ROUNDS_SPLIT', detail: 'x' }] }]])
    expect(own.problems.map((p) => p.code)).toEqual(['PLAN_ROUNDS_SPLIT', 'UNRECORDABLE'])
  })

  it('keeps only the selected skills', () => {
    expect(assemble(setup([21, 22]), [[PLAN, { records: [planRecord()], problems: [] }]], ['qa-test-plan']).items.map((i) => i.skill)).toEqual(['qa-test-plan'])
  })
})
