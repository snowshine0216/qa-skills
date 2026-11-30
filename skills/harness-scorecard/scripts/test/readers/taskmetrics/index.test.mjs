// readTaskMetrics: output/**/metrics/*.json → `task-metric` rows (SPEC D6). Real temp main root, read-only.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readTaskMetricRows } from '../../../lib/readers/taskmetrics/index.mjs'
import { ownerExample } from '../../../../../../lib/task-metrics/tests/fixtures.mjs'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { taskMetricsSlug } from '../../../../../../lib/task-metrics/paths.mjs'
import { buildExploreRunRecord } from '../../../../../qa-test-explore/scripts/lib/metrics/record.mjs'
import { T, entry, interval, summary, triage } from '../../../../../qa-test-explore/scripts/test/metrics/fixtures.mjs'

const READ_AT = '2026-11-26T05:00:00.000Z'
const put = (root, rel, value) => {
  const abs = join(root, 'output', ...rel.split('/'))
  mkdirSync(dirname(abs), { recursive: true })
  writeFileSync(abs, typeof value === 'string' ? value : `${JSON.stringify(value, null, 2)}\n`)
}

describe('readTaskMetricRows', () => {
  let root
  beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'hs-taskmetrics-')) })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('carries context.tc_name as facts.tcName, null when absent', () => {
    const base = ownerExample()
    put(root, 'automation-review/grid/2026-11-26/metrics/t1.json', { ...base, context: { ...base.context, tc_name: 'TC88963_01 - Border format' } })
    expect(readTaskMetricRows({ mainRoot: root, readAt: READ_AT }).rows[0].facts.tcName).toBe('TC88963_01 - Border format')
    put(root, 'automation-review/grid/2026-11-26/metrics/t1.json', base)
    expect(readTaskMetricRows({ mainRoot: root, readAt: READ_AT }).rows[0].facts.tcName).toBeNull()
  })

  it('a valid file becomes one task-metric row that the ledger schema accepts', () => {
    put(root, 'automation-review/grid/2026-11-26/metrics/t1.json', ownerExample())
    const out = readTaskMetricRows({ mainRoot: root, readAt: READ_AT })
    expect(out.rows).toHaveLength(1)
    const [row] = out.rows
    expect(validateRow(row)).toEqual({ ok: true, errors: [] })
    expect(row).toMatchObject({
      lane: 'task-metric', date: '2026-11-26', project: null, view: 'Grid', job: 'AGGrid_Format', model: 'claude-sonnet-5-5',
      source: { kind: 'taskmetrics', ref: 'automation-review/grid/2026-11-26/metrics/t1.json' },
    })
    expect(row.id.startsWith('task-metric:automation-review:grid%3A2026-11-26:')).toBe(true)
    expect(row.facts).toMatchObject({
      skill: 'automation-review', taskType: 'failure_triage', pipeline: 'grid', platformVersion: '11.6.1200.0167', roundId: 'grid@11.6.1200.0167', runId: 'grid:2026-11-26',
      attempt: 2, costUsd: 0.82, costSource: 'transcript', elapsedSeconds: 240, humanMinutes: 0, agentVerdict: 'IMAGE', referenceVerdict: null,
      tcId: 'TC88963_1', build: 400, parentBuild: 'AGGrid_MultiJob_Perbuild#252',
    })
    expect(row.facts.attempts).toEqual([
      { n: 1, kind: 'judge', outcome: 'invalid-output', model: 'claude-sonnet-5-5', elapsed_seconds: 130, llm_cost_usd: 0.31 },
      { n: 2, kind: 'judge-repair', outcome: 'IMAGE', model: 'claude-sonnet-5-5', elapsed_seconds: 110, llm_cost_usd: 0.51 },
    ])
  })

  it('a record rewritten later keeps the day its run started, not the day it was written', () => {
    put(root, 'automation-review/grid/2026-11-26/metrics/t1.json', { ...ownerExample(), recorded_at: '2026-12-03T09:00:00+08:00' })
    const [row] = readTaskMetricRows({ mainRoot: root, readAt: READ_AT }).rows
    expect(row.date).toBe('2026-11-26')
  })

  it('pipeline falls back to product_area, view and job to null, without context', () => {
    const { context: _context, ...bare } = ownerExample()
    put(root, 'automation-review/grid/2026-11-26/metrics/t1.json', bare)
    const [row] = readTaskMetricRows({ mainRoot: root, readAt: READ_AT }).rows
    expect(row).toMatchObject({ view: null, job: null })
    expect(row.facts).toMatchObject({ pipeline: 'grid', tcId: null, build: null, parentBuild: null })
  })

  it('an invalid or unparseable file is a warning and a quarantine entry on the receipt, never a row', () => {
    put(root, 'automation-review/grid/2026-11-26/metrics/ok.json', ownerExample())
    put(root, 'automation-review/grid/2026-11-26/metrics/bad.json', { ...ownerExample(), schema: 'nope' })
    put(root, 'defect-verify/BCIN-1/run1/metrics/junk.json', '{not json')
    const out = readTaskMetricRows({ mainRoot: root, readAt: READ_AT })
    expect(out.rows).toHaveLength(1)
    expect(out.warnings.map((w) => w.ref).sort()).toEqual(['automation-review/grid/2026-11-26/metrics/bad.json', 'defect-verify/BCIN-1/run1/metrics/junk.json'])
    expect(out.receipts).toHaveLength(1)
    expect(out.receipts[0]).toMatchObject({ sourceId: 'taskmetrics', status: 'partial', itemsRead: 3 })
    expect(out.receipts[0].quarantined.map((q) => [q.ref, q.reason])).toEqual([
      ['automation-review/grid/2026-11-26/metrics/bad.json', 'INVALID_TASK_METRICS'],
      ['defect-verify/BCIN-1/run1/metrics/junk.json', 'INVALID_TASK_METRICS'],
    ])
  })

  it('never reads metrics/versions/ and does not follow symlinks', () => {
    put(root, 'automation-review/grid/2026-11-26/metrics/versions/old.json', ownerExample())
    mkdirSync(join(root, 'elsewhere', 'metrics'), { recursive: true })
    writeFileSync(join(root, 'elsewhere', 'metrics', 'x.json'), JSON.stringify(ownerExample()))
    symlinkSync(join(root, 'elsewhere'), join(root, 'output', 'linked'))
    const out = readTaskMetricRows({ mainRoot: root, readAt: READ_AT })
    expect(out.rows).toEqual([])
    expect(out.receipts[0]).toMatchObject({ status: 'ok', itemsRead: 0 })
  })

  it('only accepts automation-review metrics from the main automation-review output tree', () => {
    const canonical = 'automation-review/grid/2026-11-26/metrics/t1.json'
    put(root, canonical, ownerExample())
    put(root, 'other/grid/2026-11-26/metrics/t1.json', ownerExample())
    const out = readTaskMetricRows({ mainRoot: root, readAt: READ_AT })
    expect(out.rows.map((r) => r.source.ref)).toEqual([canonical])
  })

  // X7b: a qa-test-explore run writes its explore_run record under output/qa-test-explore/<KEY>/<runId>/metrics/.
  it('a qa-test-explore explore_run record becomes a task-metric row of its Jira key, context kept', () => {
    const session = { sessionId: 's1', runtime: 'claude', startedAt: T('10:14:00'), endedAt: T('11:45:00'), usage: { main: [entry('10:14:00', 4000, 200)], active: [interval('10:14:00', 30_000)], subagents: [] } }
    const record = buildExploreRunRecord({ summary, triage, sessions: [session], activity: [summary.startedAt, summary.endedAt], harnessVersion: '0.2.0', recordedAt: T('12:10:05') })
    put(root, `qa-test-explore/BCIN-1234/20261127-101500/metrics/${taskMetricsSlug(record.task_id)}.json`, record)
    const out = readTaskMetricRows({ mainRoot: root, readAt: READ_AT })
    expect(out.receipts[0]).toMatchObject({ sourceId: 'taskmetrics', status: 'ok', itemsRead: 1 })
    const [row] = out.rows
    expect(validateRow(row)).toEqual({ ok: true, errors: [] })
    expect(row.facts).toMatchObject({
      skill: 'qa-test-explore', taskType: 'explore_run', runId: '20261127-101500', roundId: 'BCIN-1234@explore-20261127-101500', jiraKey: 'BCIN-1234', agentVerdict: 'ok',
    })
    expect(row.facts.steps.map((s) => [s.name, s.group])).toEqual([['coordinator', 'agent'], ['bombadil', 'machine']])
    expect(row.facts.context).toMatchObject({ replays: 2, candidates: 1, bombadil_only: 1, triaged: 3, live_minutes: 55.4 })
  })

  it('a main root with no output folder reports the source unavailable', () => {
    const out = readTaskMetricRows({ mainRoot: root, readAt: READ_AT })
    expect(out.rows).toEqual([])
    expect(out.receipts[0]).toMatchObject({ sourceId: 'taskmetrics', status: 'unavailable' })
  })

  it('does not descend past the depth bound', () => {
    put(root, 'a/b/c/d/e/f/g/h/metrics/t.json', ownerExample())
    expect(readTaskMetricRows({ mainRoot: root, readAt: READ_AT }).receipts[0].itemsRead).toBe(0)
  })
})
