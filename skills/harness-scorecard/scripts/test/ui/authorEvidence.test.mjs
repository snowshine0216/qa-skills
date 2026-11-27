// Evidence for one authored PR (SPEC-unit-details §2.7): PR link, merge and first-CI state, how it
// joined its feature, the run's status and stages, contract TCs with spec files, and the run's
// HANDOFF.md, reports/*.md and halt notes (markdown only).
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { authorBundle, listAuthorRun } from '../../lib/ui/authorEvidence.mjs'
import { evidenceTarget } from '../../lib/ui/evidenceBundle.mjs'
import { tm } from '../metrics/taskMetricFixtures.mjs'

const RUN = 'qa-wdio-author/BCIN-9416/runs/20261028T041420Z-400844eb'
const source = { kind: 'author-run', ref: `${RUN}/task.json`, hash: null, readAt: '2026-11-18T00:00:00Z' }
const authorRow = {
  id: 'author-pr:mstr-kiai/web-dossier#25357', lane: 'author-pr', date: '2026-10-28', project: 'BCIN', view: null, job: null, model: 'opus', source, corrections: [],
  facts: {
    key: 'BCIN-9416', runId: '20261028T041420Z-400844eb', repo: 'mstr-kiai/web-dossier', pr: 25357, prNumber: null, prStatus: 'pending', runStatus: 'failed',
    authorStage: 'completed', merged: true, mergedAt: '2026-10-30', firstCiGreen: true, prJoinedBy: 'spec-files', contractApproved: true,
    contract: [
      { tc: 'BCIN-9416_01', purpose: 'Filter transition', specPath: 'tests/a.spec.js', covered: true, coveredBy: 'mstr-kiai/web-dossier#25357' },
      { tc: 'BCIN-9416_02', purpose: null, specPath: null, covered: false, coveredBy: null },
    ],
  },
}
const noRun = { ...authorRow, id: 'author-pr:mstr-kiai/web-dossier#25444', source: { kind: 'github-pr', ref: 'pr:mstr-kiai/web-dossier#25444', hash: null, readAt: '2026-11-18T00:00:00Z' },
  facts: { key: 'BCIN-10482', runId: null, repo: 'mstr-kiai/web-dossier', pr: 25444, merged: true, mergedAt: '2026-11-09', firstCiGreen: true, prJoinedBy: 'feature-key', noRun: true, contract: [] } }
const feature = { id: 'feature:BCIN-9416', lane: 'feature', date: '2026-10-01', facts: { summary: 'Report filter transitions' } }
// The run's task-metric record (SPEC-records-only T39), and a shared_session record over it and another run.
const record = (row, ref) => ({ ...row, model: 'claude-opus-5-5', source: { ...row.source, kind: 'taskmetrics', ref } })
const runRecord = record(tm('wdio_author:r1', { skill: 'qa-wdio-author', type: 'wdio_author_run', runId: '20261028T041420Z-400844eb', jiraKey: 'BCIN-9416', costUsd: 21.5 }), `${RUN}/metrics/wdio_author_20261028T041420Z-400844eb.json`)
const OTHER = 'qa-wdio-author/BCIN-9416/runs/20261029T000000Z-aaaaaaaa'
const shared = record(tm('shared:s2', { skill: 'qa-wdio-author', type: 'shared_session', runId: '20261029T000000Z-aaaaaaaa', costUsd: 3, context: { shared_runs: `${OTHER};${RUN}` } }), `${OTHER}/metrics/shared_session_claude_s2.json`)
const ROWS = [authorRow, noRun, feature, runRecord, shared]

describe('listAuthorRun (temp output folder)', () => {
  let out
  beforeEach(() => {
    out = mkdtempSync(join(tmpdir(), 'harness-author-ev-'))
    const run = join(out, RUN)
    mkdirSync(join(run, 'reports'), { recursive: true })
    writeFileSync(join(run, 'HANDOFF.md'), '# BCIN-9416 handoff\n')
    writeFileSync(join(run, 'halt_plan.md'), '# halt')
    writeFileSync(join(run, 'reports', 'local-run.md'), '# local run')
    writeFileSync(join(run, 'reports', 'raw.json'), '{}')
    writeFileSync(join(run, 'pr.json'), '{}')
    writeFileSync(join(run, 'task.json'), JSON.stringify({ status: 'failed', stages: { init: { status: 'completed' }, local_run: { status: 'failed' }, pr: { status: 'pending' }, '../x': { status: 'y' } } }))
  })
  afterEach(() => rmSync(out, { recursive: true, force: true }))

  it('lists HANDOFF.md, reports/*.md and halt notes, plus the stage statuses from task.json; nothing else', () => {
    expect(listAuthorRun({ outputDir: out, key: 'BCIN-9416', runId: '20261028T041420Z-400844eb' })).toEqual({
      ref: RUN, handoff: `${RUN}/HANDOFF.md`, reports: [`${RUN}/reports/local-run.md`], halts: [`${RUN}/halt_plan.md`],
      stages: [['init', 'completed'], ['local_run', 'failed'], ['pr', 'pending']],
    })
  })
  it('a bad key or run id, a missing folder or a symlinked run lists nothing', () => {
    expect(listAuthorRun({ outputDir: out, key: '../x', runId: 'r' })).toBeNull()
    expect(listAuthorRun({ outputDir: out, key: 'BCIN-9416', runId: '../r' })).toBeNull()
    expect(listAuthorRun({ outputDir: out, key: 'BCIN-9416', runId: null })).toBeNull()
    expect(listAuthorRun({ outputDir: out, key: 'BCIN-1', runId: 'r' })).toBeNull()
    const outside = mkdtempSync(join(tmpdir(), 'harness-author-out-'))
    writeFileSync(join(outside, 'HANDOFF.md'), 'secret')
    symlinkSync(outside, join(out, 'qa-wdio-author', 'BCIN-9416', 'runs', 'linked'))
    expect(listAuthorRun({ outputDir: out, key: 'BCIN-9416', runId: 'linked' })).toBeNull()
    rmSync(outside, { recursive: true, force: true })
  })
})

describe('authorBundle', () => {
  it('an author row is an evidence target', () => {
    expect(evidenceTarget(ROWS, authorRow.id)).toEqual({ ok: true, row: authorRow })
  })
  it('header: PR link, feature, merge and CI state, how it joined and why', () => {
    const b = authorBundle(authorRow, ROWS, null)
    expect(b).toMatchObject({ id: authorRow.id, kind: 'author' })
    expect(b.header).toMatchObject({
      pr: 'mstr-kiai/web-dossier#25357', url: 'https://github.com/mstr-kiai/web-dossier/pull/25357', key: 'BCIN-9416', title: 'Report filter transitions',
      merged: true, mergedAt: '2026-10-30', firstCiGreen: true, prJoinedBy: 'spec-files', noRun: false,
      why: 'merged on 2026-10-30 · joined by the run’s spec files (the run did not record the PR)',
    })
  })
  it('run: id, status, PR stage and author stage, the listed files and the task-metric records that paid for it', () => {
    const listing = { ref: RUN, handoff: `${RUN}/HANDOFF.md`, reports: [`${RUN}/reports/local-run.md`], halts: [], stages: [['local_run', 'failed']] }
    expect(authorBundle(authorRow, ROWS, listing).run).toMatchObject({
      runId: '20261028T041420Z-400844eb', status: 'failed', prStage: 'pending', authorStage: 'completed', ref: RUN,
      handoff: `${RUN}/HANDOFF.md`, reports: [`${RUN}/reports/local-run.md`], halts: [], stages: [['local_run', 'failed']],
      records: [
        expect.objectContaining({ path: `${RUN}/metrics/wdio_author_20261028T041420Z-400844eb.json`, costUsd: 21.5 }),
        expect.objectContaining({ path: `${OTHER}/metrics/shared_session_claude_s2.json`, taskType: 'shared_session', costUsd: 3 }),
      ],
    })
  })
  it('the run folder not on this machine: its records still come from the ledger, by the run\'s path', () => {
    expect(authorBundle(authorRow, ROWS, null).run.records.map((r) => r.costUsd)).toEqual([21.5, 3])
  })
  it('contract: each TC with purpose, spec file and the PR that changed it', () => {
    expect(authorBundle(authorRow, ROWS, null).contract).toEqual(authorRow.facts.contract)
  })
  it('a PR with no author run has no run section', () => {
    const b = authorBundle(noRun, ROWS, null)
    expect(b.run).toBeNull()
    expect(b.header).toMatchObject({ noRun: true, key: 'BCIN-10482' })
  })
  it('a PR label that is not a GitHub repo#number gives no link', () => {
    const odd = { ...authorRow, facts: { ...authorRow.facts, repo: 'bad repo', pr: 3 } }
    expect(authorBundle(odd, ROWS, null).header.url).toBeNull()
  })
})
