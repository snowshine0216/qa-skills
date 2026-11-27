// writeAuthorRunMetrics: the I/O edge that gathers a run folder, builds, validates and writes the
// wdio_author_run record. Real temp folders, real stamps, a real transcript in a temp projects dir.
import { describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readTaskMetrics } from '../../../../../lib/task-metrics/writeIo.mjs'
import { validateTaskMetrics } from '../../../../../lib/task-metrics/validate.mjs'
import { gatherAuthorRun, writeAuthorRunMetrics } from '../../lib/metrics/writeIo.mjs'
import { FEATURE, RUN_ID, T } from './fixtures.mjs'
import { PLANNER_TEXT, S1, assistantAt, haltedResumedRun, lines, userAt, writeSession } from './runFolder.mjs'

const NOW = new Date(T('15:00:00'))
const metricsFiles = (runDir) => (existsSync(join(runDir, 'metrics'))
  ? readdirSync(join(runDir, 'metrics')).filter((f) => f.endsWith('.json')) : [])
const step = (record, name) => record.steps.find((s) => s.name === name)

const request = (ts, effort) => JSON.stringify({ type: 'api-request', timestamp: ts, params: { model: 'claude-opus-5-5', output_config: { effort } } })

describe('gatherAuthorRun: thinking effort (SPEC-nft-tab-layout L5)', () => {
  it('sets thinking_effort on the attempt whose session transcript carries effort, and leaves it absent on the other', () => {
    const { base, projects, runDir } = haltedResumedRun()
    try {
      writeSession(projects, S1, {
        main: lines(userAt(T('09:00:30'), 'author BCIN-7001'), request(T('09:00:40'), 'high'), assistantAt(T('09:01:00'), 2000)),
        subagents: [{ id: 'p1', agentType: 'qa-wdio-planner', text: lines(userAt(T('09:01:30'), PLANNER_TEXT), request(T('09:01:40'), 'xhigh'), assistantAt(T('09:02:00'), 5000)) }],
      })
      const { record } = gatherAuthorRun({ runDir, now: NOW, projectsDir: projects })
      expect(record.attempts.map((a) => a.thinking_effort)).toEqual(['high/xhigh', undefined])
      expect('thinking_effort' in record.attempts[1]).toBe(false)
      expect(validateTaskMetrics(record)).toEqual([])
    } finally {
      rmSync(base, { recursive: true, force: true })
    }
  })
})

describe('writeAuthorRunMetrics', () => {
  it('writes one valid record for a halted-then-resumed run: two attempts, both subagents, the gate and the minutes', async () => {
    const { base, projects, runDir } = haltedResumedRun()
    try {
      const result = await writeAuthorRunMetrics({ runDir, now: NOW, projectsDir: projects })
      expect(result.warning).toBeUndefined()
      expect(result.written).toMatch(/metrics\/.+\.json$/)
      const [one, ...rest] = readTaskMetrics(runDir)
      expect(rest).toEqual([])
      expect(one.errors).toEqual([])
      expect(one.record).toMatchObject({
        task_type: 'wdio_author_run', task_id: `wdio_author:${RUN_ID}`, run_id: RUN_ID, round_id: `${FEATURE}@author-${RUN_ID}`,
        agent_verdict: 'halted', llm_cost_source: 'transcript', human_intervention_minutes: 7, harness_version: '0.2.0',
        recorded_at: NOW.toISOString(),
      })
      expect(one.record.attempts.map((a) => [a.kind, a.outcome])).toEqual([['run', 'plan-unconfirmed'], ['resume', 'ci-job-unconfirmed']])
      expect(one.record.context).toMatchObject({ halt_stage: 'ci_job', pr_number: 99, human_minutes_plan_unconfirmed: 7, session_count: 2 })
      expect(step(one.record, 'analyze').llm_cost_usd).toBeGreaterThan(0)
      expect(step(one.record, 'author').llm_cost_usd).toBeGreaterThan(0)
      expect(step(one.record, 'plan-unconfirmed')).toMatchObject({ group: 'gate', wall_seconds: 13_498 })
      expect(one.record.evidence).toEqual(['run.json', 'task.json', 'trace.jsonl', 'metrics/human-effort.jsonl', 'receipts/'])
    } finally {
      rmSync(base, { recursive: true, force: true })
    }
  })

  it('rewrites the record on the next call and keeps the previous file in metrics/versions/', async () => {
    const { base, projects, runDir } = haltedResumedRun()
    try {
      await writeAuthorRunMetrics({ runDir, now: NOW, projectsDir: projects })
      await writeAuthorRunMetrics({ runDir, now: new Date(T('16:00:00')), projectsDir: projects })
      expect(metricsFiles(runDir)).toHaveLength(1)
      expect(readdirSync(join(runDir, 'metrics', 'versions'))).toHaveLength(1)
    } finally {
      rmSync(base, { recursive: true, force: true })
    }
  })

  it('--dry-run returns the record and writes nothing', async () => {
    const { base, projects, runDir } = haltedResumedRun()
    try {
      const result = await writeAuthorRunMetrics({ runDir, now: NOW, projectsDir: projects, dryRun: true })
      expect(result.dryRun).toBe(true)
      expect(validateTaskMetrics(result.record, { runDir })).toEqual([])
      expect(metricsFiles(runDir)).toEqual([])
    } finally {
      rmSync(base, { recursive: true, force: true })
    }
  })

  it('makes the cost unavailable when a session has no transcript', async () => {
    const { base, runDir } = haltedResumedRun()
    try {
      const empty = join(base, 'no-projects')
      mkdirSync(empty)
      const result = await writeAuthorRunMetrics({ runDir, now: NOW, projectsDir: empty, dryRun: true })
      expect(result.record).toMatchObject({ llm_cost_usd: null, llm_cost_source: 'unavailable' })
      expect(result.record.attempts.every((a) => a.llm_cost_usd === null)).toBe(true)
    } finally {
      rmSync(base, { recursive: true, force: true })
    }
  })

  it('warns about bad effort lines and still writes', async () => {
    const { base, projects, runDir } = haltedResumedRun()
    try {
      writeFileSync(join(runDir, 'metrics', 'human-effort.jsonl'), 'not json\n')
      const result = await writeAuthorRunMetrics({ runDir, now: NOW, projectsDir: projects })
      expect(result.written).toBeTruthy()
      expect(result.warnings).toEqual(['effort log lines skipped: line 1: not JSON'])
    } finally {
      rmSync(base, { recursive: true, force: true })
    }
  })

  it('skips a run with no trace and no session stamp (no attempt) with a warning', async () => {
    const base = mkdtempSync(join(tmpdir(), 'wdio-author-metrics-empty-'))
    try {
      const result = await writeAuthorRunMetrics({ runDir: base, now: NOW, projectsDir: base })
      expect(result.warning).toMatch(/^wdio_author_run record is invalid; no record written: /)
      expect(metricsFiles(base)).toEqual([])
    } finally {
      rmSync(base, { recursive: true, force: true })
    }
  })

  it('never throws: a run folder that cannot take the record gives a warning', async () => {
    const { base, projects, runDir } = haltedResumedRun()
    try {
      rmSync(join(runDir, 'metrics'), { recursive: true })
      writeFileSync(join(runDir, 'metrics'), 'a file, not a folder')
      const result = await writeAuthorRunMetrics({ runDir, now: NOW, projectsDir: projects })
      expect(result.warning).toMatch(/^wdio_author_run record not written: /)
    } finally {
      rmSync(base, { recursive: true, force: true })
    }
  })
})
