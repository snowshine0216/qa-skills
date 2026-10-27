import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { expect, test } from 'vitest'
import { qaPlansRead } from '../../lib/sources/qa-plans-adapter.mjs'
import { dailyModel } from '../../lib/daily/model.mjs'
import { tempTree, writeRun, snapshot } from './fixtures/feature.mjs'
const window = { start: '2026-10-23T00:00:00Z', end: '2026-10-25T00:00:00Z' }
const file = (dir, path, text) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text) }
test('explicit reclassification groups one execution, keeps conflicts and retest dossiers without adding TC totals', async () => {
  const tree = tempTree()
  try {
    const original = dirname(writeRun(tree.root, { name: 'original' }))
    const view = dirname(writeRun(tree.root, { name: 'view' }))
    file(view, 'RECLASSIFICATION.md', '**Original Run:** original\n**New Format:** view\n')
    file(view, 'test-results.md', (await import('node:fs')).readFileSync(join(view, 'test-results.md'), 'utf8')
      .replace('| **All** | 9 | 2 | 1 | 1 | 13 |', '| **All** | 8 | 3 | 1 | 1 | 13 |'))
    file(view, 'audit/I-01.md', '# Audit I-01\nReader report: [I-01](../findings/issues/I-01.md). Rerun of finding ORIGINAL (TC-01).\n')
    file(view, 'audit/I-02.md', '# Audit I-02\nReader report: [I-02](../findings/issues/I-02.md). Rerun of finding OTHER (TC-02).\n')
    file(original, 'run-context.json', JSON.stringify({ id: 'original', status: 'finished' }))
    const selected = dirname(writeRun(tree.root, { name: 'selected-rerun' }))
    file(selected, 'run-context.json', JSON.stringify({ id: 'selected-rerun', parentCampaignRun: '../original', selectedCases: ['TC-01'] }))
    const before = snapshot(tree.root)
    const read = await qaPlansRead(tree.root, { requireSummary: true })(window)
    expect(read.runs.find(run => run.run === 'view').lineage).toMatchObject({
      executionId: 'BCIN-1/original', relation: 'reclassification',
      retestDossiers: ['BCIN-1/runs/view/audit/I-01.md', 'BCIN-1/runs/view/audit/I-02.md'] })
    expect(read.runs.find(run => run.run === 'selected-rerun').lineage).toMatchObject({
      executionId: 'BCIN-1/selected-rerun', relation: 'selected-execution', parentExecutionId: 'BCIN-1/original' })
    const observations = read.runs.map(run => ({ ...run, kind: 'qa-plans', sourceId: 'qa-plans', time: run.startedAt }))
    const report = dailyModel({ input: { runId: 'fixture' }, window,
      collection: { observations, sources: [{ id: 'qa-plans', state: 'complete' }], gaps: [] } })
    const stream = report.streams.find(row => row.id === 'feature-testing')
    expect(stream).toMatchObject({ handled: null, succeeded: null, failed: null, blocked: null, state: 'partial' })
    expect(stream.executions).toHaveLength(2)
    expect(stream.executions.find(row => row.id === 'BCIN-1/original').views).toHaveLength(2)
    expect(report.gaps).toContainEqual(expect.objectContaining({ code: 'feature-lineage-conflict', key: 'BCIN-1/original' }))
    expect(report.items).toHaveLength(3)
    expect(snapshot(tree.root)).toEqual(before)
  } finally { tree.dispose() }
})
