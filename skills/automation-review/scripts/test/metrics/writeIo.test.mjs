import { afterEach, describe, expect, it } from 'vitest'
import { appendFileSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { readTaskMetrics } from '../../../../../lib/task-metrics/index.mjs'
import { writeRunMetrics } from '../../lib/metrics/writeIo.mjs'
import { priceSessions } from '../../lib/metrics/sessionsIo.mjs'
import { makeRun, undecided, writeCodexFileTranscript, writeCodexTranscripts, writeTranscripts } from './fixtures.mjs'

let roots = []
afterEach(() => { roots.forEach((r) => rmSync(r, { recursive: true, force: true })); roots = [] })
const NOW = new Date('2026-11-26T08:00:00Z')

const setup = (opts) => { const f = makeRun(opts); roots.push(f.root); return f }
const records = (runDir) => readTaskMetrics(runDir)
const byType = (runDir, type) => records(runDir).map((r) => r.record).filter((r) => r.task_type === type)

describe('writeRunMetrics at handed-off', () => {
  it('a --no-judge case (decision null) still gets a triage record: NOT ASSESSED, one not-judged attempt at cost 0 (T16 live finding)', async () => {
    const { root, runDir } = setup({ cases: [undecided('TC9')] })
    const out = await writeRunMetrics({ runDir, dataRoot: root, env: { CLAUDE_PROJECTS_DIR: `${root}/none` }, now: NOW })
    expect(out).toMatchObject({ written: 2, invalid: 0, warnings: [] })
    const [triage] = byType(runDir, 'failure_triage')
    expect(triage).toMatchObject({ agent_verdict: 'NOT ASSESSED', attempt: 1, llm_cost_usd: 0 })
    expect(triage.attempts[0]).toMatchObject({ kind: 'not-judged', outcome: 'NOT ASSESSED', llm_cost_usd: 0 })
  })
  it('a clean round (no cases) still writes its review_run, so the round counts as reviewed (T16 live finding)', async () => {
    const { root, runDir } = setup({ cases: [] })
    const out = await writeRunMetrics({ runDir, dataRoot: root, env: { CLAUDE_PROJECTS_DIR: `${root}/none` }, now: NOW })
    expect(out).toMatchObject({ written: 1, invalid: 0, warnings: [] })
    expect(byType(runDir, 'review_run')).toHaveLength(1)
    expect(byType(runDir, 'failure_triage')).toHaveLength(0)
  })
  it('writes a valid triage record per case and one review_run; rule attempts cost 0, judge attempts have no transcript', async () => {
    const { root, runDir } = setup()
    const out = await writeRunMetrics({ runDir, dataRoot: root, env: { CLAUDE_PROJECTS_DIR: `${root}/none` }, now: NOW })
    expect(out).toMatchObject({ written: 4, invalid: 0, warnings: [] })
    expect(records(runDir).every((r) => r.errors.length === 0)).toBe(true)
    const triage = byType(runDir, 'failure_triage')
    expect(triage.map((r) => r.attempts[0].kind).toSorted()).toEqual(['judge', 'judge', 'rule'])
    expect(triage.find((r) => r.attempts[0].kind === 'rule')).toMatchObject({ llm_cost_source: 'reported', llm_cost_usd: 0, round_id: 'grid@11.6.1200.0167', platform_version: '11.6.1200.0167', product_area: 'grid', harness_version: '2.0.0' })
    expect(triage.find((r) => r.attempts[0].kind === 'judge')).toMatchObject({ llm_cost_source: 'unavailable', llm_cost_usd: null })
    expect(byType(runDir, 'review_run')).toHaveLength(1)
    expect(byType(runDir, 'review_run')[0]).toMatchObject({ task_id: 'review_run:grid@11.6.1200.0167', agent_verdict: null, elapsed_seconds: 361 })
  })

  it('splits a judge subagent cost evenly over its cluster and the sum equals the session total', async () => {
    const { root, runDir } = setup()
    const projectsDir = writeTranscripts(root, runDir)
    await writeRunMetrics({ runDir, dataRoot: root, env: { CLAUDE_PROJECTS_DIR: projectsDir }, now: NOW })
    const triage = byType(runDir, 'failure_triage').filter((r) => r.attempts[0].kind === 'judge')
    expect(triage.map((r) => r.llm_cost_usd)).toEqual([1, 1]) // one judge subagent of $2 (1M sonnet input tokens), split over its 2 cases
    expect(triage.map((r) => r.steps[0].tokens)).toEqual([500_000, 500_000])
    expect(triage.map((r) => r.steps[0].llm_cost_usd)).toEqual([1, 1])
    const run = byType(runDir, 'review_run')[0]
    expect(run.steps[0]).toMatchObject({ name: 'review', tokens: 1_000_000, llm_cost_usd: run.llm_cost_usd, wall_seconds: 361 })
    const all = records(runDir).reduce((s, r) => s + (r.record.llm_cost_usd ?? 0), 0)
    expect(all).toBeCloseTo(run.llm_cost_usd + 2)
    expect(run.attempts[0].llm_cost_usd).toBeGreaterThan(0) // the orchestrator main thread
  })

  it('records Codex cost, tokens, AI time and wall time, and is idempotent', async () => {
    const { root, runDir } = setup()
    const env = { CODEX_HOME: writeCodexTranscripts(root, runDir), CLAUDE_PROJECTS_DIR: `${root}/none` }
    await writeRunMetrics({ runDir, dataRoot: root, env, now: NOW })
    const judged = byType(runDir, 'failure_triage').filter((record) => record.attempts[0].kind === 'judge')
    expect(judged.map((record) => record.steps[0].tokens)).toEqual([275, 275])
    expect(judged.map((record) => record.steps[0].ai_seconds)).toEqual([78.5, 78.5])
    expect(judged.every((record) => record.llm_cost_source === 'transcript' && record.llm_cost_usd > 0)).toBe(true)
    expect(byType(runDir, 'review_run')[0]).toMatchObject({ model: 'gpt-5.6-sol', attempts: [{ model: 'gpt-5.6-sol' }] })
    expect(byType(runDir, 'review_run')[0].steps[0]).toMatchObject({ model: 'gpt-5.6-sol', tokens: 1100, ai_seconds: 358, wall_seconds: 361 })
    const before = records(runDir).map((record) => readFileSync(record.path, 'utf8'))
    await writeRunMetrics({ runDir, dataRoot: root, env, now: new Date('2026-11-26T09:00:00Z') })
    expect(records(runDir).map((record) => readFileSync(record.path, 'utf8'))).toEqual(before)
  })

  it('keeps Codex tokens and time when a child model has no rate', async () => {
    const { root, runDir } = setup()
    const env = { CODEX_HOME: writeCodexTranscripts(root, runDir, { childModel: 'gpt-future' }) }
    await writeRunMetrics({ runDir, dataRoot: root, env, now: NOW })
    const judged = byType(runDir, 'failure_triage').filter((record) => record.attempts[0].kind === 'judge')
    expect(judged.map((record) => record.steps[0])).toEqual(judged.map(() => expect.objectContaining({ llm_cost_usd: null, tokens: 275, ai_seconds: 78.5 })))
    expect(judged.every((record) => record.llm_cost_source === 'unavailable' && record.llm_cost_usd === null)).toBe(true)
    expect(records(runDir).every((record) => record.errors.length === 0)).toBe(true)
  })

  it('records a completed Codex filing stamp as its own review-run attempt and step', async () => {
    const { root, runDir } = setup()
    const codexHome = writeCodexTranscripts(root, runDir)
    writeCodexFileTranscript(root, runDir, codexHome)
    await writeRunMetrics({ runDir, dataRoot: root, env: { CODEX_HOME: codexHome }, now: NOW })
    const run = byType(runDir, 'review_run')[0]
    expect(run.attempts.at(-1)).toMatchObject({ kind: 'file', model: 'gpt-5.6-sol', elapsed_seconds: 70 })
    expect(run.steps.at(-1)).toMatchObject({ name: 'file', tokens: 330, ai_seconds: 68, wall_seconds: 70 })
    expect(run.steps.reduce((sum, step) => sum + step.llm_cost_usd, 0)).toBeCloseTo(run.llm_cost_usd)
  })

  it('deduplicates a shared Codex parent across overlapping runs and excludes foreign children', async () => {
    const { root, runDir } = setup()
    const sibling = join(root, 'output', 'automation-review', 'grid', '2026-11-26-2')
    const { mkdirSync, writeFileSync } = await import('node:fs')
    mkdirSync(join(sibling, 'receipts'), { recursive: true })
    writeFileSync(join(sibling, 'receipts', 'session-codex-parent.json'), JSON.stringify({
      schema: 1, skill: 'automation-review', runtime: 'codex', sessionId: 'codex-parent',
      startedAt: '2026-11-26T04:00:10Z', endedAt: '2026-11-26T04:05:00Z',
    }))
    const codexHome = writeCodexTranscripts(root, runDir, { foreignRunDir: sibling, orphan: true })
    await writeRunMetrics({ runDir, dataRoot: root, env: { CODEX_HOME: codexHome }, now: NOW })
    const judged = byType(runDir, 'failure_triage').filter((record) => record.attempts[0].kind === 'judge')
    expect(judged.map((record) => record.steps[0].tokens)).toEqual([275, 275])
    expect(byType(runDir, 'review_run')[0].steps[0]).toMatchObject({ tokens: 0, llm_cost_usd: 0 })
    // A review window with no usage still names the session's model and effort (customapp 2026-11-28 live finding).
    expect(byType(runDir, 'review_run')[0].attempts[0]).toMatchObject({ kind: 'review', model: 'gpt-5.6-sol', thinking_effort: 'high/xhigh' })
    expect(byType(runDir, 'review_run')[0].steps[0]).toMatchObject({ model: 'gpt-5.6-sol', effort: 'high/xhigh' })
    const siblingStamp = {
      skill: 'automation-review', runtime: 'codex', sessionId: 'codex-parent', stampDir: sibling,
      startedAt: '2026-11-26T04:00:10Z', endedAt: '2026-11-26T04:05:00Z',
    }
    const [pricedSibling] = priceSessions([siblingStamp], { projectsDir: `${root}/none`, codexHome, dataRoot: root, runDir: sibling, now: NOW })
    expect(Object.keys(pricedSibling.cost.bySubagent).toSorted()).toEqual(['codex-parent-foreign', 'codex-parent-orphan'])
    expect(records(runDir).every((record) => record.errors.length === 0)).toBe(true)
  })

  it('sets thinking_effort on the session-priced attempts when the transcript carries effort (SPEC-nft-tab-layout L5)', async () => {
    const { root, runDir } = setup()
    const projectsDir = writeTranscripts(root, runDir)
    const request = (ts, effort) => `${JSON.stringify({ type: 'api-request', timestamp: ts, params: { model: 'claude-opus-5-5', output_config: { effort } } })}\n`
    appendFileSync(join(projectsDir, '-repo', 's1.jsonl'), request('2026-11-26T04:00:03.000Z', 'high'))
    appendFileSync(join(projectsDir, '-repo', 's1', 'subagents', 'agent-j.jsonl'), request('2026-11-26T04:03:00.000Z', 'medium'))
    await writeRunMetrics({ runDir, dataRoot: root, env: { CLAUDE_PROJECTS_DIR: projectsDir }, now: NOW })
    expect(records(runDir).every((r) => r.errors.length === 0)).toBe(true)
    const triage = byType(runDir, 'failure_triage')
    expect(triage.filter((r) => r.attempts[0].kind === 'judge').map((r) => r.attempts[0].thinking_effort)).toEqual(['high/medium', 'high/medium'])
    expect('thinking_effort' in triage.find((r) => r.attempts[0].kind === 'rule').attempts[0]).toBe(false)
    expect(byType(runDir, 'review_run')[0].attempts[0].thinking_effort).toBe('high/medium')
  })

  it('leaves thinking_effort absent when the transcript carries none', async () => {
    const { root, runDir } = setup()
    await writeRunMetrics({ runDir, dataRoot: root, env: { CLAUDE_PROJECTS_DIR: writeTranscripts(root, runDir) }, now: NOW })
    expect(records(runDir).flatMap((r) => r.record.attempts).some((a) => 'thinking_effort' in a)).toBe(false)
  })

  it('is idempotent: a second write changes nothing', async () => {
    const { root, runDir } = setup()
    const env = { CLAUDE_PROJECTS_DIR: `${root}/none` }
    await writeRunMetrics({ runDir, dataRoot: root, env, now: NOW })
    const before = records(runDir).map((r) => readFileSync(r.path, 'utf8'))
    await writeRunMetrics({ runDir, dataRoot: root, env, now: new Date('2026-11-26T09:00:00Z') })
    expect(records(runDir).map((r) => readFileSync(r.path, 'utf8'))).toEqual(before)
  })

  it('never throws into the run: a missing run.json is a warning', async () => {
    const { root, runDir } = setup()
    rmSync(`${runDir}/run.json`)
    const out = await writeRunMetrics({ runDir, dataRoot: root, env: {}, now: NOW })
    expect(out.warnings).toEqual(['metrics: run.json is missing'])
  })
})

describe('writeRunMetrics after the hand check', () => {
  it('appends a hand attempt and keeps the earlier judge attempt unchanged', async () => {
    const { root, runDir } = setup()
    const env = { CLAUDE_PROJECTS_DIR: `${root}/none` }
    await writeRunMetrics({ runDir, dataRoot: root, env, now: NOW })
    const before = byType(runDir, 'failure_triage').find((r) => r.task_id.endsWith(':TC3'))
    const later = makeRun({ withHand: true }); roots.push(later.root)
    // the same folder, advanced: rewrite run.json with the hand stage and add the hand result
    const { writeFileSync } = await import('node:fs')
    writeFileSync(`${runDir}/run.json`, readFileSync(`${later.runDir}/run.json`))
    await writeRunMetrics({ runDir, dataRoot: root, env, now: NOW })
    const after = byType(runDir, 'failure_triage').find((r) => r.task_id.endsWith(':TC3'))
    expect(after.attempts.map((a) => a.kind)).toEqual(['judge', 'hand'])
    expect(after.attempts[0]).toEqual(before.attempts[0])
    expect(after.attempt).toBe(2)
    expect(byType(runDir, 'review_run')[0].attempts.map((a) => a.kind)).toEqual(['review', 'hand-stage'])
  })
})

describe('writeRunMetrics settling events (reference and evaluation)', () => {
  const person = (caseId, verdict, minutes) => `${JSON.stringify({ apiVersion: 'qa-review/v1', kind: 'Outcome', caseKey: caseId.split(':').slice(2).join(':'), settles: caseId, event: 'hand-verdict', value: { verdict, when: '2026-11-26', ...(minutes ? { minutes } : {}) }, observedAt: '2026-11-26T06:00:00Z', source: { kind: 'person', ref: 'outcome add' } })}\n`

  it('leaves reference_verdict and evaluation null with no settling event', async () => {
    const { root, runDir } = setup()
    await writeRunMetrics({ runDir, dataRoot: root, env: { CLAUDE_PROJECTS_DIR: `${root}/none` }, now: NOW })
    expect(byType(runDir, 'failure_triage').every((r) => r.reference_verdict === null && r.evaluation.outcome_correct === null && r.evaluation.failure_category === null)).toBe(true)
  })

  it('a person outcome sets them on the settled call only, and its minutes become human_intervention_minutes', async () => {
    const { root, runDir, caseId } = setup()
    const { mkdirSync, writeFileSync } = await import('node:fs')
    mkdirSync(`${root}/output/automation-review/registry`, { recursive: true })
    writeFileSync(`${root}/output/automation-review/registry/outcomes.jsonl`, person(caseId('TC3'), 'FAIL SCRIPT', 15))
    await writeRunMetrics({ runDir, dataRoot: root, env: { CLAUDE_PROJECTS_DIR: `${root}/none` }, now: NOW })
    const tc3 = byType(runDir, 'failure_triage').find((r) => r.task_id.endsWith(':TC3'))
    expect(tc3).toMatchObject({ reference_verdict: 'SCRIPT', human_intervention_minutes: 15, evaluation: { outcome_correct: false, failure_category: 'POSSIBLE PROD' } })
    expect(byType(runDir, 'failure_triage').find((r) => r.task_id.endsWith(':TC2')).reference_verdict).toBeNull()
  })
})
