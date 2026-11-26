// `status --metric areview.tc-fail-frequency` and `status --platform-version` as a real process over a temp store
// (SPEC D6, T12-T13, criteria 6-7). The ledger holds task-metric rows written through the real store.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
// Per-test budgets: spawns × BASH_TIMEOUT_MS (60 s) plus setup headroom (spawn-timeout-budget guard, #374).
import { BASH_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { openStore } from '../../lib/ledger/store.mjs'
import { attempt, tm } from '../metrics/taskMetricFixtures.mjs'
import { mkdirSync } from 'node:fs'

const RUN_SH = join(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'), 'run.sh')
const status = (root, args) => spawnSync('bash', [RUN_SH, 'status', ...args], { env: { ...process.env, QA_SKILLS_MAIN_ROOT: root }, encoding: 'utf8', timeout: BASH_TIMEOUT_MS })

const round = (n, day, version, pipeline = 'grid', view = 'Grid') => ({ roundId: `${pipeline}@${version}#${n}`, platformVersion: version, runId: `${pipeline}:${day}`, pipeline, view, date: day })
const review = (r) => tm(`run:${r.roundId}`, { ...r, type: 'review_run', agentVerdict: null, attempts: [attempt(1, 'orchestrate', 1, 60)] })
const fail = (r, tc, cost = 1) => tm(`${r.roundId}:${tc}`, { ...r, tcId: tc, attempts: [attempt(1, 'judge', cost)] })
const R1 = round(1, '2026-11-24', '11.6.1'); const R2 = round(2, '2026-11-25', '11.6.2'); const C1 = round(1, '2026-11-25', '11.6.2', 'customapp', 'CustomAppWebTest')
const rows = [review(R1), review(R2), review(C1), fail(R1, 'TC1_01'), fail(R2, 'TC1_01'), fail(R2, 'TC2_01'), fail(C1, 'TC1_01', 3)]
  .map(({ date, ...row }, i) => ({ ...row, date: [R1, R1, R2, R2, R2, R2, C1][i].date.slice(0, 10) }))

describe('status (CLI): TC failure frequency, platform version and pipeline breakdowns', () => {
  let root
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'hs-tcfreq-'))
    const paths = dataPaths(root)
    mkdirSync(paths.dir, { recursive: true })
    const store = openStore(paths.store)
    const receipts = ['areview-summary', 'taskmetrics'].map((sourceId) => ({ sourceId, status: 'ok', startedAt: 'a', finishedAt: 'b', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null }))
    try { store.appendRows(rows, '2026-11-26T00:00:00.000Z', { receipts }) } finally { store.close() }
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('lists failed rounds per pipeline and TC, sorted, honouring --limit', () => {
    const out = status(root, ['--metric', 'areview.tc-fail-frequency', '--limit', '2'])
    expect(out.status).toBe(0)
    const body = JSON.parse(out.stdout)
    expect(body.result).toMatchObject({ metricId: 'areview.tc-fail-frequency', kind: 'view', count: 3 })
    expect(body.result.entries.map((e) => [e.pipeline, e.tcId, e.failedRounds, e.roundsReviewed])).toEqual([['grid', 'TC1_01', 2, 2], ['customapp', 'TC1_01', 1, 1]])
  }, 70_000)

  it('--breakdown pipeline gives one group per pipeline; --platform-version narrows the rows and the denominator', () => {
    const grouped = JSON.parse(status(root, ['--metric', 'areview.tc-fail-frequency', '--breakdown', 'pipeline']).stdout)
    expect(grouped.breakdown.map((g) => [g.key, g.result.count]).sort()).toEqual([['customapp', 1], ['grid', 2], ['libraryhome', null], ['reporteditor', null], ['subscription', null]])
    const narrowed = JSON.parse(status(root, ['--metric', 'areview.tc-fail-frequency', '--platform-version', '11.6.2', '--limit', '10']).stdout)
    expect(narrowed.filter).toEqual({ platformVersion: '11.6.2' })
    expect(narrowed.result.entries.map((e) => [e.pipeline, e.tcId, e.failedRounds, e.roundsReviewed])).toEqual([['customapp', 'TC1_01', 1, 1], ['grid', 'TC1_01', 1, 1], ['grid', 'TC2_01', 1, 1]])
  }, 130_000)

  it('cost by pipeline: --breakdown pipeline on a cost metric, All first via the plain result', () => {
    const body = JSON.parse(status(root, ['--metric', 'cost.total:automation-review', '--breakdown', 'pipeline']).stdout)
    expect(body.result.metricId).toBe('cost.total:automation-review')
    expect(body.breakdown.map((g) => g.key).sort()).toEqual(['customapp', 'grid', 'libraryhome', 'reporteditor', 'subscription'])
  }, 70_000)

  it('--limit must be a positive integer', () => {
    const out = status(root, ['--metric', 'areview.tc-fail-frequency', '--limit', 'x'])
    expect(out.status).toBe(1)
    expect(JSON.parse(out.stdout)).toMatchObject({ error: 'INVALID_LIMIT' })
  }, 70_000)

  it('--breakdown platform-version works on a cost metric', () => {
    const body = JSON.parse(status(root, ['--metric', 'cost.total:automation-review', '--breakdown', 'platform-version']).stdout)
    expect(body.breakdown.map((g) => g.key).sort()).toEqual(['11.6.1', '11.6.2'])
  }, 70_000)
})
