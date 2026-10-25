import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { tempTree, writeRun, snapshot } from '../../../../../lib/qa-plans/run-reader/tests/fixtures.mjs'
import { request, space } from './fixtures/space.mjs'
test('daily retains real feature Run-start metrics and keeps unfinished runs in progress', async () => {
  const s = space(), tree = tempTree()
  try {
    writeRun(tree.root, { name: 'old', start: '2026-10-24 17:56:19' })
    writeRun(tree.root, { name: 'finished', start: '2026-10-24 17:56:20' })
    writeRun(tree.root, { name: 'running', start: '2026-10-25 17:56:19', state: '**running (TC-03)**' })
    writeRun(tree.root, { name: 'paused', start: '2026-10-25 16:00', state: '**paused: waiting**' })
    writeRun(tree.root, { name: 'at-end', start: '2026-10-25 17:56:20' })
    const before = snapshot(tree.root)
    const result = await s.cli(request({ sources: [{ sourceId: 'qa-plans' }] }), undefined, { env: { QA_PLANS_ROOT: tree.root } })
    expect(result.exitCode).toBe(0)
    const stream = JSON.parse(readFileSync(result.paths.reportPath)).streams.find(item => item.id === 'feature-testing')
    expect(stream).toMatchObject({ state: 'complete', unit: 'TC', handled: 36, inProgress: 2, inProgressUnit: 'runs', succeeded: 27, failed: 6, blocked: 3 })
    expect(stream.quality).toContain('3 true')
    expect(stream.quality).toContain('0 false')
    expect(stream.details.filter(item => item.outcome === 'in-progress')).toHaveLength(2)
    expect(snapshot(tree.root)).toEqual(before)
  } finally { tree.dispose(); s.cleanup() }
})
