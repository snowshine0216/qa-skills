import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { expect, test } from 'vitest'
import { qaPlansRead } from '../../lib/sources/qa-plans-adapter.mjs'
import { dailyModel } from '../../lib/daily/model.mjs'
import { tempTree, writeRun, snapshot } from './fixtures/feature.mjs'
const window = { start: '2026-10-23T00:00:00+08:00', end: '2026-10-25T00:00:00+08:00' }
function run(root, name, counts) {
  const path = writeRun(root, { feature: 'SYN-1', name, candidates: [['', '']] })
  writeFileSync(path, readFileSync(path, 'utf8').replace('| **All** | 9 | 2 | 1 | 1 | 13 |', `| **All** | ${counts.join(' | ')} |`))
  return dirname(path)
}
test('sanitized original audit-shaped 52/147-case replay retains competing views and separate retest dossiers', async () => {
  const tree = tempTree()
  try {
    run(tree.root, 'feature-one', [13, 6, 33, 0, 52])
    run(tree.root, 'original', [0, 11, 131, 5, 147])
    const view = run(tree.root, 'classification', [28, 5, 66, 48, 147])
    writeFileSync(join(view, 'RECLASSIFICATION.md'), '**Original Run:** original\n')
    mkdirSync(join(view, 'audit'))
    for (const id of ['I-01', 'I-02']) writeFileSync(join(view, 'audit', `${id}.md`), `# Audit ${id}\nRerun of a prior candidate; human verdict pending.\n`)
    const selected = run(tree.root, 'selected', [0, 0, 3, 0, 3])
    writeFileSync(join(selected, 'run-context.json'), JSON.stringify({ parentCampaignRun: '../original', selectedCases: ['TC-01', 'TC-02', 'TC-21'] }))
    const before = snapshot(tree.root)
    const source = await qaPlansRead(tree.root, { requireSummary: true })(window)
    const observations = source.runs.map(item => ({ ...item, kind: 'qa-plans', sourceId: 'qa-plans', time: item.startedAt }))
    const report = dailyModel({ input: { runId: 'sanitized-audit' }, window,
      collection: { observations, sources: [{ id: 'qa-plans', state: 'complete' }], gaps: [] } })
    const stream = report.streams.find(item => item.id === 'feature-testing')
    expect(source.skipped).toEqual([])
    expect(stream.executions).toHaveLength(3)
    expect(stream.handled).toBeNull()
    const execution = stream.executions.find(item => item.id === 'SYN-1/original')
    expect(execution.views.map(item => item.tc)).toEqual([
      { pass: 28, fail: 5, blocked: 66, notRun: 48, total: 147 },
      { pass: 0, fail: 11, blocked: 131, notRun: 5, total: 147 }])
    expect(execution.retestDossiers).toHaveLength(2)
    expect(report.items.every(item => item.metadata.candidateEvidence[0].humanVerdict === '')).toBe(true)
    expect(snapshot(tree.root)).toEqual(before)
  } finally { tree.dispose() }
})
