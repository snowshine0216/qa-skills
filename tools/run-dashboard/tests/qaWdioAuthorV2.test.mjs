import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  authorPausedFixture, failedFixture, finalizedFixture, haltedFixture, plannerPausedFixture,
} from './qaWdioAuthorV2/lifecycle.mjs'
import {
  FEEDBACK_SHA256, PRIOR_PURPOSE, PROCEDURE_ACTION, v1ResumeFixture, v2RevisionFixture,
} from './qaWdioAuthorV2/revision.mjs'
import { FEATURE, recompute, seedRun, T, V2_STAGES } from './qaWdioAuthorV2/seed.mjs'

const tempDirs = []
const laterThan = (stage) => V2_STAGES.slice(V2_STAGES.indexOf(stage) + 1)
const phaseOf = (detail, stage) => detail.phases.find((row) => row.stage === stage)

function materialize(runId, build) {
  const root = mkdtempSync(join(tmpdir(), 'wdio-v2-'))
  tempDirs.push(root)
  const runDir = join(root, 'output', 'qa-wdio-author', FEATURE, 'runs', runId)
  mkdirSync(runDir, { recursive: true })
  return recompute(seedRun(root, { runId, ...build({ runId, runDir }) }))
}

afterEach(() => tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })))

describe('qa-wdio-author generic-v2 lifecycle fixtures', () => {
  it('renders a plan-unconfirmed halt as halted with later stages not_run', () => {
    const { detail } = materialize('20260826T100000Z-halted', haltedFixture)
    const plan = phaseOf(detail, 'plan')
    expect(detail.phases.map((row) => row.stage)).toEqual([...V2_STAGES])
    expect(phaseOf(detail, 'analyze').disposition.startsWith('closed')).toBe(true)
    expect(plan.disposition).toBe('halted')
    expect(plan.steps.some((step) => /plan-unconfirmed/.test(step.sample_reason))).toBe(true)
    expect(phaseOf(detail, 'init').wall_time_ms).toBe(4000)
    for (const stage of laterThan('plan')) expect(phaseOf(detail, stage).disposition).toBe('not_run')
  })

  it('renders planner-paused analyze with one unmeasured dispatched call', () => {
    const { detail } = materialize('20260826T100000Z-planner', plannerPausedFixture)
    const call = detail.llm_calls[0]
    expect(phaseOf(detail, 'analyze').disposition).toBe('paused')
    expect(detail.headline.llm_calls).toBe(1)
    expect(call.lifecycle).toBe('dispatched')
    expect(call.agent_name).toBe('analyze-wdio-r1')
    expect(call.prompt_path).toMatch(/automation_contract\.draft\.json\.prompt\.txt$/)
    expect(call.receipt_required).toBe(true)
    expect(call.tokens_total).toBeNull()
    expect(detail.headline.llm_tokens_total).toBeNull()
    expect(detail.headline.llm_tokens_unmeasured_calls).toBe(1)
    expect(detail.headline.llm_cost_usd).toBeNull()
    expect(detail.headline.llm_cost_status).toBe('unavailable')
    for (const stage of laterThan('analyze')) expect(phaseOf(detail, stage).disposition).toBe('not_run')
  })

  it('renders author-paused with one dispatched author-wdio call', () => {
    const { detail } = materialize('20260826T100000Z-author', authorPausedFixture)
    expect(phaseOf(detail, 'author').disposition).toBe('paused')
    expect(detail.headline.llm_calls).toBe(1)
    expect(detail.llm_calls[0].lifecycle).toBe('dispatched')
    expect(detail.llm_calls[0].agent_name).toBe('author-wdio')
    for (const stage of laterThan('author')) expect(phaseOf(detail, stage).disposition).toBe('not_run')
  })

  it('renders a local_run failure with the recorded error and later stages not_run', () => {
    const { detail } = materialize('20260826T100000Z-failed', failedFixture)
    const localRun = phaseOf(detail, 'local_run')
    expect(localRun.disposition).toBe('failed')
    expect(localRun.is_failure).toBe(true)
    expect(JSON.stringify(localRun.errors)).toMatch(/missing green prefix/)
    for (const stage of laterThan('local_run')) expect(phaseOf(detail, stage).disposition).toBe('not_run')
  })

  it('renders a finalized eleven-row ledger with mixed tokens and labeled USD', () => {
    const { detail } = materialize('20260826T100000Z-final', finalizedFixture)
    expect(detail.phases).toHaveLength(11)
    expect(detail.phases.every((row) => row.disposition.startsWith('closed'))).toBe(true)
    expect(detail.headline.llm_calls).toBe(2)
    expect(detail.headline.llm_tokens_total).toBe(1550)
    expect(detail.headline.llm_tokens_source).toBe('mixed')
    expect(detail.headline.llm_cost_usd).toBeCloseTo(0.03165, 10)
    expect(detail.headline.llm_cost_status).toBe('estimated')
    expect(detail.headline.wall_clock_ms).toBe(Date.parse(T[11]) - Date.parse(T[0]))
    expect(new Set(detail.llm_calls.map((call) => call.call_id)).size).toBe(2)
    expect(detail.phases.some((row) => row.invocation.measurable)).toBe(true)
    expect(detail.artifacts.length).toBeGreaterThan(0)
    expect(detail.phases.some((row) => row.totals.gates_pass > 0)).toBe(true)
  })
})

function artifactPaths(detail) {
  return detail.artifacts.map((row) => row.rel_path || row.path)
}

describe('qa-wdio-author v1/v2 persisted artifacts', () => {
  it('renders a v2 plan-unconfirmed revision from disk artifacts only', () => {
    const { detail } = materialize('20260831T120000Z-v2-rev', v2RevisionFixture)
    const paths = artifactPaths(detail).join('\n')
    const plan = phaseOf(detail, 'plan')
    expect(plan.disposition).toBe('halted')
    expect(paths).toMatch(/ledger\/automation_contract\.json/)
    expect(paths).toMatch(/work\/automation_plan\.md/)
    expect(paths).toMatch(/context\/plan_feedback\/r1\.md/)
    expect(paths).toMatch(/context\/plan_feedback\/r1\.json/)
    expect(paths).toMatch(/ledger\/history\/r1\/automation_contract\.json/)
    expect(paths).toMatch(/ledger\/history\/r1\/automation_plan\.md/)
    expect(paths).toMatch(/context\/automation_requirements\.json/)
    expect(detail.artifacts.find((row) => /automation_plan\.md$/.test(row.rel_path || row.path))).toMatchObject({
      on_disk: true,
    })
    expect(detail.artifacts.some((row) => /plan_feedback\/r1\.json$/.test(row.rel_path || row.path))).toBe(true)
    expect(FEEDBACK_SHA256).toMatch(/^[a-f0-9]{64}$/)
    expect(PROCEDURE_ACTION.length).toBeGreaterThan(0)
  })

  it('still renders an unfinished v1 resume without inventing history', () => {
    const { detail } = materialize('20260831T120000Z-v1-resume', v1ResumeFixture)
    const paths = artifactPaths(detail).join('\n')
    expect(phaseOf(detail, 'plan').disposition).toBe('halted')
    expect(paths).toMatch(/ledger\/automation_contract\.json/)
    expect(paths).toMatch(/work\/automation_plan\.md/)
    expect(paths).not.toMatch(/ledger\/history\//)
    expect(paths).not.toMatch(/plan_feedback\//)
    expect(paths).not.toContain(PRIOR_PURPOSE)
  })
})
