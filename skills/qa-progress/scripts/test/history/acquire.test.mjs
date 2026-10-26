import { afterEach, expect, test } from 'vitest'
import { mkdtempSync, readFileSync, realpathSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { captureHistory } from '../../lib/history/capture.mjs'

const roots = []
const space = () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'history-detail-retry-')))
  roots.push(root)
  return root
}
afterEach(() => roots.forEach(root => rmSync(root, { recursive: true, force: true })))

test('unavailable pull detail keeps its source retryable while completed sources stay retained', async () => {
  const fixtureRoot = space()
  const input = { captureId: 'detail-retry', from: '2026-10-19', until: '2026-10-26',
    timeZone: 'Asia/Shanghai', actor: 'fixture', principal: 'fixture-reader',
    sources: [{ sourceId: 'automation-prs' }, { sourceId: 'qa-plans' }] }
  let searches = 0, details = 0, plans = 0
  const github = Object.assign(async () => {
    searches++
    return { total_count: 1, items: [{ id: 7, number: 7 }] }
  }, { pullDetail: async () => {
    details++
    if (details === 1) throw Object.assign(new Error('transient'), { status: 503 })
    return { merged_at: '2026-10-20T00:00:00Z' }
  } })
  const dependencies = { fixtureRoot, readers: { github, qaPlans: async () => {
    plans++
    return { status: 'complete', runs: [], skipped: [] }
  } } }

  const first = await captureHistory(input, dependencies)
  const firstPull = first.sources[0]
  const firstPath = first.receipts[0].path
  const firstAttempt = readFileSync(join(first.capturePath, firstPath), 'utf8')
  expect(firstPull).toMatchObject({ read: 'partial', historicalCoverage: 'partial' })
  expect(firstPull.gaps).toContainEqual(expect.objectContaining({ code: 'detail-unavailable', key: 'web-dossier#7' }))
  expect(firstPull.observations).toEqual([])

  const recovered = await captureHistory(input, dependencies)
  expect(recovered.sources[0]).toMatchObject({ read: 'complete', attempt: 2 })
  expect(recovered.sources[0].observations).toHaveLength(1)
  expect(recovered.sources[0].observations[0]).toMatchObject({ identity: 'github:mstr-kiai/web-dossier:7:pull-request' })
  expect(recovered.receipts).toHaveLength(3)
  expect(readFileSync(join(first.capturePath, firstPath), 'utf8')).toBe(firstAttempt)
  expect([searches, details, plans]).toEqual([2, 2, 1])

  expect(await captureHistory(input, dependencies)).toEqual(recovered)
  expect([searches, details, plans]).toEqual([2, 2, 1])
  const sourceDirectory = join(first.capturePath, 'source', firstPath.split('/')[1])
  const attempts = readdirSync(sourceDirectory)
  expect(attempts).toEqual(['attempt-1', 'attempt-2'])
})
