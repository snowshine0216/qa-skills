import { afterEach, expect, test } from 'vitest'
import { chmodSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { captureHistory, readHistoryWindow } from '../../lib/history/index.mjs'
import { historyQaPlansRead } from '../../lib/history/qa-plans.mjs'
import { writeRun } from '../../../../../lib/qa-plans/run-reader/tests/fixtures.mjs'
const roots = []
const space = () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'history-plan-recovery-')))
  roots.push(root)
  return root
}
afterEach(() => roots.forEach(root => rmSync(root, { recursive: true, force: true })))
const input = { captureId: 'recover', from: '2026-10-19', until: '2026-10-26', timeZone: 'Asia/Shanghai',
  actor: 'fixture', principal: 'fixture', sources: [{ sourceId: 'qa-plans' }, { sourceId: 'ai-labels' }] }
const pageBytes = result => result.receipts.flatMap(ref => {
  const receipt = JSON.parse(readFileSync(join(result.capturePath, ref.path)))
  return [ref, ...receipt.evidence].map(file => [file.path, readFileSync(join(result.capturePath, file.path), 'utf8')])
})
test('real unreadable run recovers in a new attempt without reacquiring independent completed work', async () => {
  const plans = space(), path = writeRun(plans, { start: '2026-10-20 10:00' })
  const valid = readFileSync(path, 'utf8'), reader = historyQaPlansRead(plans)
  chmodSync(path, 0o000)
  let plansCalls = 0, jiraCalls = 0, now = '2026-10-27T00:00:00Z'
  const dependencies = { fixtureRoot: space(), clock: () => now, readers: {
    qaPlans: bounds => { plansCalls++; return reader(bounds) },
    jira: async () => { jiraCalls++; return { issues: [] } },
  } }
  try {
    const first = await captureHistory(input, dependencies), accepted = pageBytes(first)
    expect(first.sources[0]).toMatchObject({ read: 'partial', attempt: 1 })
    expect(first.sources[0].gaps).toContainEqual(expect.objectContaining({ code: 'run-malformed' }))
    chmodSync(path, 0o600)
    expect(readFileSync(path, 'utf8')).toBe(valid)
    expect((await reader(first.window)).runs).toHaveLength(1)
    now = '2026-10-28T00:00:00Z'
    const recovered = await captureHistory(input, dependencies)
    expect(recovered.sources[0]).toMatchObject({ read: 'complete', historicalCoverage: 'partial', attempt: 2 })
    expect(recovered.sources[0].observations).toHaveLength(1)
    expect(recovered.receipts).toHaveLength(3)
    for (const [path, bytes] of accepted) expect(readFileSync(join(first.capturePath, path), 'utf8')).toBe(bytes)
    const project = cutoff => readHistoryWindow({ captures: [recovered.capturePath, recovered.capturePath],
      window: recovered.window, knowledgeCutoff: cutoff })
    expect(project('2026-10-27T12:00:00Z').observations).toHaveLength(0)
    expect(project('2026-10-29T00:00:00Z').observations).toHaveLength(1)
    expect(await captureHistory(input, dependencies)).toEqual(recovered)
    expect([plansCalls, jiraCalls]).toEqual([2, 1])
  } finally { chmodSync(path, 0o600) }
})
