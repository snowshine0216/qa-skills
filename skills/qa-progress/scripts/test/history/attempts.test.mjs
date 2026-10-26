import { afterEach, expect, test } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { captureHistory, readHistoryWindow } from '../../lib/history/index.mjs'
import { historyQaPlansRead } from '../../lib/history/qa-plans.mjs'
import { writeRun } from '../../../../../lib/qa-plans/run-reader/tests/fixtures.mjs'
const roots = []
const space = () => { const root = realpathSync(mkdtempSync(join(tmpdir(), 'history-v1-status-'))); roots.push(root); return root }
afterEach(() => roots.forEach(root => rmSync(root, { recursive: true, force: true })))
test.each(['plans', 'github'])('copied retained v1 %s complete-with-omission receipt retries without rewriting accepted bytes', async kind => {
  const fixture = JSON.parse(readFileSync(new URL(`./fixtures/v1-${kind}.json`, import.meta.url)))
  const fixtureRoot = space(), plans = space()
  for (const [path, bytes] of Object.entries(fixture.files)) {
    mkdirSync(dirname(join(fixtureRoot, path)), { recursive: true })
    writeFileSync(join(fixtureRoot, path), bytes)
  }
  const before = JSON.parse(fixture.files['runs/legacy/reports/capture.json'])
  expect(before.sources[0].read).toBe('complete')
  expect(before.sources[0].gaps.map(gap => gap.code)).toContain(kind === 'plans' ? 'run-malformed' : 'detail-unavailable')
  writeRun(plans, { start: '2026-10-20 10:00' })
  let calls = 0, independent = 0
  const github = Object.assign(async () => { calls++; return { items: [{ id: 7, number: 7 }], total_count: 1 } },
    { pullDetail: async () => ({ merged_at: '2026-10-20T00:00:00Z' }) })
  const qaPlans = historyQaPlansRead(plans)
  const deps = { fixtureRoot, clock: () => '2026-10-28T00:00:00Z', readers: { github,
    qaPlans: bounds => { calls++; return qaPlans(bounds) }, jira: async () => { independent++; throw new Error('completed') } } }
  const recovered = await captureHistory(fixture.input, deps)
  expect(recovered.sources[0]).toMatchObject({ read: 'complete', historicalCoverage: 'partial', attempt: 2 })
  expect(recovered.sources[0].observations).toHaveLength(1)
  expect(recovered.receipts).toHaveLength(3)
  for (const [path, bytes] of Object.entries(fixture.files).filter(([path]) => !path.includes('/ledger/') && !path.endsWith('/reports/capture.json'))) {
    expect(readFileSync(join(fixtureRoot, path), 'utf8')).toBe(bytes)
  }
  const project = cutoff => readHistoryWindow({ captures: [recovered.capturePath], window: recovered.window, knowledgeCutoff: cutoff })
  expect(project('2026-10-27T12:00:00Z').observations).toHaveLength(0)
  expect(project('2026-10-29T00:00:00Z').observations).toHaveLength(1)
  expect(await captureHistory(fixture.input, deps)).toEqual(recovered)
  expect([calls, independent]).toEqual([1, 0])
})
