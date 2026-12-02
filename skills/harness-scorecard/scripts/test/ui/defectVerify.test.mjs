// Defect verify drilldown (SPEC-verify-metrics verify-view). Pure: task-metric rows made from real defect-verify
// records in; defects → runs → stages, the batch overhead row, the per-stage summary and the nextAction mix out.
import { describe, expect, it } from 'vitest'
import { defectVerify } from '../../lib/ui/defectVerify.mjs'
import { NO_FEATURE } from '../../lib/metrics/dims.mjs'
import { tm } from '../metrics/taskMetricFixtures.mjs'
import { RECORDS, defectVerifyRows } from './defectVerifyFixtures.mjs'

const AS_OF = '2026-11-30'
const view = (filter = {}, rows = defectVerifyRows) => defectVerify(rows, { filter, asOf: AS_OF })
const defectOf = (v, key) => v.defects.find((d) => d.key === key)
const sum = (values) => values.reduce((a, b) => a + b, 0)

describe('defectVerify: defects and runs', () => {
  const v = view()

  it('one entry per defect key, sorted by latest run date desc; foreign skills are ignored', () => {
    const withForeign = view({}, [...defectVerifyRows, tm('x', { skill: 'automation-review', date: '2026-11-29' })])
    expect(withForeign.defects.map((d) => d.key)).toEqual(['BCIN-3', 'BCIN-1', 'BCIN-2', 'BCIN-4'])
  })

  it('a defect with a single and a batch run: runs newest first, totals summed, mode from the batch record', () => {
    const d = defectOf(v, 'BCIN-1')
    expect(d.runs.map((r) => [r.id, r.date, r.mode, r.verdict, r.costSource])).toEqual([
      ['20261125T0100Z-claude', '2026-11-25', 'batch', 'FIXED', 'transcript'],
      ['20261124T0100Z-claude', '2026-11-24', 'single', 'FIXED', 'transcript'],
    ])
    expect(d.latestVerdict).toBe('FIXED')
    expect(d.nextAction).toBe('VERIFY')
    expect(d.totals.runs).toBe(2)
    expect(d.totals.usd).toBeCloseTo(RECORDS.runA.llm_cost_usd + RECORDS.runB.llm_cost_usd, 12)
    expect(d.totals.aiSeconds).toBe(296)
    expect(d.totals.ownerMinutes).toBe(4)
    expect(d.runs[0].traceComplete).toBe(1)
  })

  it('the Jira settle comes from the verify lane row of that key, null when there is none', () => {
    expect(defectOf(v, 'BCIN-1').jiraSettle).toEqual({ result: 'pass', labelName: 'ai-verify-pass', verified: '2026-11-25', outcome: 'window-open', status: null })
    expect(defectOf(v, 'BCIN-2').jiraSettle).toBeNull()
  })

  it('a skipped run keeps its verdict SKIPPED, the stages it ran and its nextAction', () => {
    const d = defectOf(v, 'BCIN-2')
    expect(d.latestVerdict).toBe('SKIPPED')
    expect(d.nextAction).toBe('AWAIT_ENV_UPGRADE')
    expect(d.runs[0].mode).toBe('batch')
    expect(d.runs[0].stages.map((s) => s.name)).toEqual(['read-ticket', 'build-inclusion', '(between steps)'])
  })

  it('a pilot defect_assessment is mode pilot, with no stages and unknown AI time', () => {
    const [run] = defectOf(v, 'BCIN-3').runs
    expect(run).toMatchObject({ id: 'pilot-20261126T0100Z', mode: 'pilot', verdict: 'testable', usd: RECORDS.pilot.llm_cost_usd, aiSeconds: null, traceComplete: null, stages: [] })
    expect(defectOf(v, 'BCIN-3').nextAction).toBeNull()
  })

  it('an unavailable record stays null, never 0', () => {
    const d = defectOf(v, 'BCIN-4')
    expect(d.runs[0]).toMatchObject({ usd: null, costSource: 'unavailable', aiSeconds: null })
    // Its stages stay (status and wall time from the trace); their cost and AI time are unknown, never 0.
    expect(d.runs[0].stages.map((s) => s.phase)).toEqual(['Jira read', 'Build inclusion', 'Case plan', 'Case plan', 'Case verify', 'Verdict', 'Verdict', 'Comment post', 'Apply'])
    d.runs[0].stages.forEach((s) => expect(s).toMatchObject({ status: 'ok', usd: null, tokens: null, aiSeconds: null }))
    expect(d.runs[0].stages[0].wallSeconds).toBe(60)
    expect(d.totals.usd).toBeNull()
    expect(d.totals.aiSeconds).toBeNull()
  })
})

describe('defectVerify: stages', () => {
  const v = view()
  const runA = defectOf(v, 'BCIN-1').runs[1]

  it('one stage per record step, with phase, status, cost and time', () => {
    expect(runA.stages.map((s) => [s.phase, s.name, s.status])).toEqual([
      ['Jira read', 'read-ticket', 'ok'], ['Build inclusion', 'build-inclusion', 'ok'], ['Case plan', 'case-list', 'ok'], ['Case plan', 'approve-cases', 'ok'],
      ['Case verify', 'browser-confirm', 'ok'], ['Verdict', 'verdict', 'ok'], ['Verdict', 'approve-verdict', 'ok'], ['Comment post', 'comment', 'ok'],
      ['Apply', 'apply', 'ok'], [null, '(between steps)', null],
    ])
    expect(runA.stages[4]).toMatchObject({ tokens: 20000, aiSeconds: 120, wallSeconds: 360 })
  })

  it('each stage carries the plain context facts of that stage', () => {
    const by = Object.fromEntries(runA.stages.map((s) => [s.name, s.facts]))
    expect(by['build-inclusion']).toEqual({ inclusion_next_action: 'VERIFY', inclusion_checks: 1, inclusion_build: 'build-7', install_app: 0 })
    expect(by['read-ticket']).toEqual({ linked_prs: 1 })
    expect(by['browser-confirm']).toEqual({ cases_passed: 2, cases_failed: 0, cases_blocked: 0, screenshots: null })
    expect(by.apply).toEqual({ label_applied: 1, transition: 'closed' })
    expect(by['(between steps)']).toEqual({})
  })

  it('a priced run: its stage USD sums to the record total', () => {
    const priced = v.defects.flatMap((d) => d.runs).filter((r) => r.usd !== null && r.stages.length > 0)
    expect(priced.map((r) => r.id).sort()).toEqual(['20261124T0100Z-claude', '20261125T0100Z-claude', '20261125T0130Z-claude'])
    priced.forEach((r) => expect(sum(r.stages.map((s) => s.usd))).toBeCloseTo(r.usd, 12))
  })
})

describe('defectVerify: batch overhead', () => {
  it('verify_batch records are their own row, never a defect and never spread over the defects', () => {
    const v = view()
    expect(v.defects.flatMap((d) => d.runs).map((r) => r.id)).not.toContain('verify_batch')
    expect(v.batchOverhead.usd).toBeCloseTo(RECORDS.batch.llm_cost_usd + RECORDS.pilotBatch.llm_cost_usd, 12)
    expect(v.batchOverhead.aiSeconds).toBeNull()
    expect(v.batchOverhead.runs.map((r) => [r.id, r.date, r.batchSize, r.ownerMinutes])).toEqual([
      ['pilot-20261126T0100Z', '2026-11-26', 1, 0], ['20261125T0100Z-claude', '2026-11-25', 2, 3],
    ])
    expect(defectOf(v, 'BCIN-1').totals.usd).toBeCloseTo(RECORDS.runA.llm_cost_usd + RECORDS.runB.llm_cost_usd, 12)
  })

  it('no batch rows: usd and aiSeconds 0, runs empty', () => {
    const rows = defectVerifyRows.filter((r) => r.facts?.taskType !== 'verify_batch')
    expect(view({}, rows).batchOverhead).toEqual({ usd: 0, aiSeconds: 0, runs: [] })
  })
})

describe('defectVerify: stageSummary and nextActionMix', () => {
  const v = view()
  const byPhase = Object.fromEntries(v.stageSummary.map((s) => [s.phase, s]))

  // BCIN-4's unavailable run keeps its 9 owner stages (no session, so no '(between steps)' step): +1 run per owner phase.
  it('one row per phase in the owner order, then the unphased steps', () => {
    expect(v.stageSummary.map((s) => [s.phase, s.n])).toEqual([
      ['Jira read', 4], ['Build inclusion', 4], ['Case plan', 3], ['Case verify', 3], ['Verdict', 3], ['Comment post', 3], ['Apply', 3], ['(between steps)', 3],
    ])
  })

  it('means are per run (a phase sums its steps), and skip null values', () => {
    expect(byPhase['Case plan']).toMatchObject({ meanAiSeconds: 4, meanWallSeconds: 120 })
    expect(byPhase['Case plan'].meanUsd).toBeCloseTo(0.016, 12)
    expect(byPhase['Case verify']).toMatchObject({ meanAiSeconds: 120, meanWallSeconds: 360 })
    expect(byPhase['(between steps)'].meanWallSeconds).toBeNull()
  })

  it('failed and skipped rates are over the runs that have that phase', () => {
    // One failed (run B) of the three runs that reached each stage (runs A, B and the unavailable BCIN-4 run).
    expect(byPhase['Case verify']).toMatchObject({ failedRate: 1 / 3, skippedRate: 0 })
    expect(byPhase['Comment post']).toMatchObject({ failedRate: 0, skippedRate: 1 / 3 })
    expect(byPhase['Jira read']).toMatchObject({ failedRate: 0, skippedRate: 0 })
  })

  it('nextActionMix counts each defect\'s latest inclusion nextAction', () => {
    expect(v.nextActionMix).toEqual({ VERIFY: 2, AWAIT_ENV_UPGRADE: 1 })
  })
})

describe('defectVerify: filter', () => {
  it('the date filter applies to runs and batch rows', () => {
    const v = view({ from: '2026-11-25' })
    expect(v.defects.map((d) => d.key)).toEqual(['BCIN-3', 'BCIN-1', 'BCIN-2'])
    expect(defectOf(v, 'BCIN-1').runs.map((r) => r.id)).toEqual(['20261125T0100Z-claude'])
    expect(v.stageSummary.find((s) => s.phase === 'Case plan').n).toBe(1)
  })

  it('a feature filter keeps the defects on that feature and the batches that ran them', () => {
    const v = view({ feature: 'BCIN-100' })
    expect(v.defects.map((d) => d.key)).toEqual(['BCIN-1'])
    expect(v.batchOverhead.runs.map((r) => r.id)).toEqual(['20261125T0100Z-claude'])
  })

  it('the no-feature filter keeps the defects with no feature key', () => {
    const v = view({ feature: NO_FEATURE })
    expect(v.defects.map((d) => d.key)).toEqual(['BCIN-3', 'BCIN-2', 'BCIN-4'])
    expect(v.batchOverhead.runs.map((r) => r.id)).toEqual(['pilot-20261126T0100Z', '20261125T0100Z-claude'])
  })
})

// SPEC defect-verify-verdicts V1.2, V1.3: a Next step per defect (from its latest verdict, Jira settle and env) and
// the verdict mix.
describe('defectVerify: nextStep and verdictMix', () => {
  const v = view()

  it('each defect carries its next step', () => {
    expect(Object.fromEntries(v.defects.map((d) => [d.key, d.nextStep]))).toEqual({
      'BCIN-3': null, 'BCIN-1': null, 'BCIN-2': 're-check when the env upgrades', 'BCIN-4': null,
    })
  })

  it('a FIXED still Ready For Validation is for its owner to close and counts as Awaiting owner', () => {
    const rfv = { id: 'defect:BCIN-1', lane: 'defect', date: '2026-11-01', project: 'BCIN', view: null, job: null, model: null, source: { kind: 'test', ref: 't', hash: null, readAt: 'x' }, facts: { status: 'Ready For Validation', statusCategory: 'indeterminate', featureKeys: [] }, corrections: [], verdictOverride: null }
    const w = view({}, [...defectVerifyRows, rfv])
    expect(defectOf(w, 'BCIN-1')).toMatchObject({ nextStep: 'owner to close', jiraSettle: { outcome: 'awaiting-owner' } })
    expect(w.verdictMix).toMatchObject({ FIXED: 1, awaitingOwner: 1 })
  })

  it('a BLOCKED defect reads unblock: <reason> from its latest run\'s context.blocked_reason', () => {
    const blocked = (reason) => tm('BCIN-9', { skill: 'defect-verify', type: 'defect_verification', date: '2026-11-28', jiraKey: 'BCIN-9', runId: 'r9', agentVerdict: 'BLOCKED', context: { blocked_reason: reason } })
    expect(defectOf(view({}, [blocked('no QA_ENV_PQ2SM credentials')]), 'BCIN-9').nextStep).toBe('unblock: no QA_ENV_PQ2SM credentials')
    expect(defectOf(view({}, [blocked(null)]), 'BCIN-9').nextStep).toBe('unblock')
    expect(defectOf(view({}, [blocked('x')]), 'BCIN-9').runs[0]).not.toHaveProperty('blockedReason')
  })

  it('a NO_ENV defect reads configure the env slot, with its latest run\'s context.no_env_slots', () => {
    const noEnv = (slots) => tm('BCIN-8', { skill: 'defect-verify', type: 'defect_verification', date: '2026-11-28', jiraKey: 'BCIN-8', runId: 'r8', agentVerdict: 'NO_ENV', context: { no_env_slots: slots } })
    expect(defectOf(view({}, [noEnv('PQ2SM')]), 'BCIN-8').nextStep).toBe('configure the env slot: PQ2SM')
    expect(defectOf(view({}, [noEnv(null)]), 'BCIN-8').nextStep).toBe('configure the env slot')
    expect(defectOf(view({}, [noEnv('x')]), 'BCIN-8').runs[0]).not.toHaveProperty('noEnvSlots')
    expect(view({}, [noEnv(null)]).verdictMix).toMatchObject({ NO_ENV: 1, other: 0 })
  })

  it('the verdict mix counts each defect by its latest verdict', () => {
    expect(v.verdictMix).toEqual({ FIXED: 2, awaitingOwner: 0, NOT_FIXED: 0, BLOCKED: 0, NOT_TESTABLE: 0, SKIPPED: 1, NO_ENV: 0, other: 1 })
  })
})

describe('defectVerify: outcomes', () => {
  it('carries the outcome cards over the keyed defects and each defect its latest run why facts', () => {
    const v = view()
    expect(v.outcomes.tried).toBe(v.defects.filter((d) => d.key).length)
    expect(v.outcomes.cards.reduce((a, c) => a + c.value, 0)).toBe(v.outcomes.tried)
    expect(defectOf(v, 'BCIN-2').why).toMatchObject({ skipReason: 'AWAIT_ENV_UPGRADE', nextAction: 'AWAIT_ENV_UPGRADE' })
    expect(v.outcomes.why.find((g) => g.id === 'skipped').categories.map((c) => c.id)).toContain('AWAIT_ENV_UPGRADE')
  })
})

describe('defectVerify: blocked category', () => {
  it('a run that recorded blocked_category carries it in why', () => {
    const row = defectVerifyRows.find((r) => r.facts?.jiraKey === 'BCIN-1' && r.lane === 'task-metric')
    const blocked = { ...row, id: `${row.id}-b`, date: '2026-11-29', facts: { ...row.facts, runId: '20261129T0100Z-claude', agentVerdict: 'BLOCKED', context: { ...row.facts.context, blocked_category: 'access', blocked_reason: 'no creds' } } }
    expect(defectOf(view({}, [...defectVerifyRows, blocked]), 'BCIN-1').why).toMatchObject({ blockedCategory: 'access', blockedReason: 'no creds' })
  })
})
