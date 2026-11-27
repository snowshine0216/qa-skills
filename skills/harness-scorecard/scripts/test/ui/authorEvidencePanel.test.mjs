// The evidence panel for one authored PR (SPEC-unit-details §2.7). Pure HTML from the author bundle.
import { describe, expect, it } from 'vitest'
import { evidencePanel } from '../../../ui/js/render/evidencePanel.js'

const RUN = 'qa-wdio-author/BCIN-9416/runs/r1'
const bundle = (patch = {}) => ({
  id: 'author-pr:mstr-kiai/web-dossier#25357', kind: 'author',
  header: {
    pr: 'mstr-kiai/web-dossier#25357', url: 'https://github.com/mstr-kiai/web-dossier/pull/25357', key: 'BCIN-9416', title: 'Filter <transitions>',
    merged: true, mergedAt: '2026-10-30', firstCiGreen: false, prJoinedBy: 'spec-files', noRun: false, why: 'merged on 2026-10-30 · joined by the run’s spec files',
  },
  run: {
    runId: 'r1', status: 'failed', prStage: 'pending', authorStage: 'completed', ref: RUN, handoff: `${RUN}/HANDOFF.md`, reports: [`${RUN}/reports/local-run.md`],
    halts: [`${RUN}/halt_plan.md`], stages: [['author', 'completed'], ['local_run', 'failed']],
    records: [{ rowId: 'task-metric:qa-wdio-author:r1', path: `${RUN}/metrics/wdio_author_r1.json`, skill: 'qa-wdio-author', taskType: 'wdio_author_run', runId: 'r1',
      model: 'claude-opus-5-5', costUsd: 21.5, costSource: 'backfill', elapsedSeconds: 60, attempts: [{ n: 1, kind: 'run', outcome: 'ok', model: 'claude-opus-5-5', elapsedSeconds: 60, costUsd: 21.5 }] }],
  },
  contract: [
    { tc: 'BCIN-9416_01', purpose: 'Filter transition', specPath: 'tests/a.spec.js', covered: true, coveredBy: 'mstr-kiai/web-dossier#25357' },
    { tc: 'BCIN-9416_02', purpose: null, specPath: null, covered: false, coveredBy: null },
  ],
  ...patch,
})

describe('evidencePanel for an authored PR', () => {
  const html = evidencePanel(bundle())
  it('header: a GitHub link that opens a new tab, escaped feature title, merge and CI state, why', () => {
    expect(html).toContain('Evidence · authored PR')
    expect(html).toContain('href="https://github.com/mstr-kiai/web-dossier/pull/25357" target="_blank" rel="noopener noreferrer"')
    expect(html).toContain('Filter &lt;transitions&gt;')
    expect(html).toContain('merged 2026-10-30')
    expect(html).toContain('first CI red')
    expect(html).toContain('merged on 2026-10-30 · joined by the run’s spec files')
  })
  it('run: status, stages, files as viewer buttons, and its task-metric record with path and cost', () => {
    expect(html).toContain('r1')
    expect(html).toContain('local_run failed')
    expect(html).toContain(`data-evidence-open="${RUN}/HANDOFF.md"`)
    expect(html).toContain(`data-evidence-open="${RUN}/reports/local-run.md"`)
    expect(html).toContain(`data-evidence-open="${RUN}/halt_plan.md"`)
    expect(html).toContain('$21.50')
    expect(html).toContain(`${RUN}/metrics/wdio_author_r1.json`)
    expect(html).not.toContain('No task-metric record')
  })
  it('a run with no record says so', () => {
    expect(evidencePanel(bundle({ run: { ...bundle().run, records: [] } }))).toContain('No task-metric record')
  })
  it('contract: each TC with its spec file and the PR that changed it, or why not', () => {
    expect(html).toContain('BCIN-9416_01')
    expect(html).toContain('tests/a.spec.js')
    expect(html).toContain('changed by mstr-kiai/web-dossier#25357')
    expect(html).toContain('no spec file in the contract')
  })
  it('a PR with no run and no contract says so; no URL means no link', () => {
    const none = evidencePanel(bundle({ run: null, contract: [], header: { ...bundle().header, url: null, noRun: true } }))
    expect(none).toContain('No qa-wdio-author run recorded this PR')
    expect(none).toContain('No approved automation contract')
    expect(none).not.toContain('href="https://github.com')
  })
})
