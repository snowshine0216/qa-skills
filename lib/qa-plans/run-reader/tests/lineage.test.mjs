import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { expect, test } from 'vitest'
import { readRunsInWindow } from '../readRuns.mjs'
import { tempTree, writeRun } from './fixtures.mjs'
const put = (dir, name, text) => { mkdirSync(dirname(join(dir, name)), { recursive: true }); writeFileSync(join(dir, name), text) }
test('candidate source title and technical gate remain distinct from blank human fields and alias source links', async () => {
  const tree = tempTree()
  try {
    const report = writeRun(tree.root, { candidates: [['', '']] }), dir = dirname(report)
    writeFileSync(report, readFileSync(report, 'utf8').replace('| DC-1 | Finding 1 |', '| DC-1 | [Finding 1](findings/issues/I-01.md) |'))
    put(dir, 'findings/issues/I-01.md', '# I-01: [Format] Synthetic formatting fails\n\n- Kind/state: product (confirmed) / open; reproduction gate verified\n- Recorded: 2026-10-23T10:52:46.868Z\n- Audit: [I-01](../../audit/I-01.md)\n')
    put(dir, 'audit/I-01.md', '# Audit I-01\nRerun of original [candidate](../findings/issues/I-01.md).\n')
    const { runs } = await readRunsInWindow(tree.root)
    expect(runs[0].candidateEvidence).toEqual([expect.objectContaining({ id: 'DC-1', humanVerdict: '', jira: '',
      title: 'I-01: [Format] Synthetic formatting fails', technicalAssessment: 'product (confirmed) / open; reproduction gate verified',
      recordedAt: '2026-10-23T10:52:46.868Z', sourceRef: 'BCIN-1/runs/run-a/findings/issues/I-01.md',
      relatedRefs: ['BCIN-1/runs/run-a/audit/I-01.md'] })])
  } finally { tree.dispose() }
})
test('a folder suffix alone never merges executions', async () => {
  const tree = tempTree()
  try {
    writeRun(tree.root, { name: 'first' }); writeRun(tree.root, { name: 'first-rerender' })
    const { runs } = await readRunsInWindow(tree.root)
    expect(runs.map(run => run.lineage.executionId)).toEqual(['BCIN-1/first', 'BCIN-1/first-rerender'])
  } finally { tree.dispose() }
})
test('optional lineage evidence cannot resolve outside its run', async () => {
  const tree = tempTree(), outside = tempTree()
  try {
    const dir = dirname(writeRun(tree.root))
    put(outside.root, 'context.json', '{}')
    symlinkSync(join(outside.root, 'context.json'), join(dir, 'run-context.json'))
    const read = await readRunsInWindow(tree.root)
    expect(read.runs).toEqual([])
    expect(read.skipped[0].error).toContain('outside run folder')
  } finally { tree.dispose(); outside.dispose() }
})
