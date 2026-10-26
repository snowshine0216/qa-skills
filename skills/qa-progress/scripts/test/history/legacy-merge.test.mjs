import { afterEach, expect, test } from 'vitest'
import { mkdtempSync, realpathSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { immutable } from '../../lib/history/storage.mjs'
import { captureHistory } from '../../lib/history/capture.mjs'
import { projectFacts } from '../../lib/history/project-facts.mjs'
const roots = []
afterEach(() => roots.forEach(root => rmSync(root, { recursive: true, force: true })))
function legacyFixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'history-legacy-')))
  roots.push(root)
  const time = '2026-10-20T00:00:00.000Z'
  const payload = { issueId: '7', key: 'web-dossier#7', kind: 'pull-request', number: 7, time }
  const fact = { identity: 'github:mstr-kiai/web-dossier:7:pull-request', revision: `merge:${time}`,
    revisionKind: 'immutable-event', hash: digestValue(payload), payload }
  const path = join(root, 'facts', `${digestValue([fact.identity, fact.revision])}.json`)
  immutable(path, fact)
  return { root, path, bytes: readFileSync(path, 'utf8'), fact: { ...fact, eventAt: time, observedAt: '2026-10-27T00:00:00Z' } }
}
const input = { captureId: 'fresh', from: '2026-10-19', until: '2026-10-26', timeZone: 'Asia/Shanghai',
  actor: 'fixture', principal: 'fixture', sources: [{ sourceId: 'automation-prs' }] }
const readers = merged_at => ({ github: Object.assign(async () => ({ items: [{ id: 7, number: 7 }], total_count: 1 }),
  { pullDetail: async () => ({ merged_at }) }) })
const entry = observations => ({ receipt: { observations }, reference: { path: 'synthetic/receipt.json', hash: 'fixture' } })

test('changed merge time conflicts with retained v1 registry facts without writing a new revision', async () => {
  const legacy = legacyFixture()
  const result = await captureHistory(input, { fixtureRoot: legacy.root, readers: readers('2026-10-21T00:00:00Z') })
  expect(result).toMatchObject({ exitCode: 3, error: 'SOURCE_CONFLICT' })
  expect(result.sources[0]).toMatchObject({ read: 'failed', observations: [] })
  expect(result.sources[0].gaps).toContainEqual(expect.objectContaining({ code: 'source-conflict', key: 'web-dossier#7' }))
  expect(readdirSync(join(legacy.root, 'facts'))).toHaveLength(1)
  expect(readFileSync(legacy.path, 'utf8')).toBe(legacy.bytes)
})

test('identical retained v1 and fresh PR observations deduplicate with their original provenance', async () => {
  const legacy = legacyFixture()
  const result = await captureHistory(input, { fixtureRoot: legacy.root, readers: readers(legacy.fact.eventAt) })
  expect(result.exitCode).toBe(0)
  const observations = projectFacts([entry([legacy.fact]), entry(result.sources[0].observations)], result.window)
  expect(observations).toHaveLength(1)
  expect(observations[0].provenance.map(item => item.revision)).toEqual([legacy.fact.revision, 'merge'])
  expect(readdirSync(join(legacy.root, 'facts'))).toHaveLength(1)
  expect(readFileSync(legacy.path, 'utf8')).toBe(legacy.bytes)
  expect(projectFacts([entry([legacy.fact])], result.window)[0].revision).toBe(legacy.fact.revision)
})

test('tampered legacy registry identity fails integrity instead of bypassing the old fact', async () => {
  const legacy = legacyFixture()
  writeFileSync(legacy.path, legacy.bytes.replace(':7:pull-request', ':8:pull-request'))
  await expect(captureHistory(input, { fixtureRoot: legacy.root, readers: readers(legacy.fact.eventAt) }))
    .rejects.toThrow('INTEGRITY_FAILURE')
  expect(readdirSync(join(legacy.root, 'facts'))).toHaveLength(1)
})

test('independently retained legacy and new revisions with conflicting payloads fail projection', async () => {
  const legacy = legacyFixture(), root = realpathSync(mkdtempSync(join(tmpdir(), 'history-fresh-')))
  roots.push(root)
  const fresh = await captureHistory(input, { fixtureRoot: root, readers: readers('2026-10-21T00:00:00Z') })
  expect(() => projectFacts([entry([legacy.fact]), entry(fresh.sources[0].observations)], fresh.window))
    .toThrow('SOURCE_CONFLICT')
})
