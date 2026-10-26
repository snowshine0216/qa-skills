import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync, readFileSync, rmSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { rebuildIndex } from '../../lib/dashboard/index.mjs'
import { queryIndex } from '../../lib/dashboard/query.mjs'
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
export function fixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'review-index-')))
  const snapshot = { schema: 'qa-progress-review-items/v1', observedAt: '2026-10-26T04:00:00Z', sourceRef: 'retained audit',
    coverage: [{ sourceId: 'rtt', state: 'partial' }], gaps: [{ code: 'verification-time-missing' }], items: [
      { id: 'known:A', key: 'A', stream: 'rtt', kind: 'membership', title: 'Known without event', eventTime: null, observedAt: '2026-10-26T04:00:00Z', metadata: { resolvedAt: '2026-10-10T00:00:00Z' } },
      { id: 'pr:1', key: '#1', stream: 'script-fix', kind: 'pull-request', title: 'Repair panel', eventTime: '2026-10-08T00:00:00Z', metadata: {} }] }
  const bytes = JSON.stringify(snapshot)
  writeFileSync(join(root, 'snapshot.json'), bytes)
  const manifest = { schema: 'qa-progress-dashboard-intake/v1', sources: [{ id: 'audit', type: 'item-snapshot', path: 'snapshot.json', sha256: hash(bytes) }] }
  return { root, manifest, dbPath: join(root, 'review.sqlite'), bytes }
}
describe('persistent review index', () => {
  it('rebuilds identically and retains untimed membership plus exact provenance under period filters', async () => {
    const f = fixture()
    try {
      const first = await rebuildIndex(f)
      const second = await rebuildIndex(f)
      expect(second.digest).toBe(first.digest)
      const result = queryIndex({ ...f, period: 'daily', date: '2026-10-08' })
      expect(result.items.map(row => row.key)).toEqual(['A', '#1'])
      expect(result.items[0].eventTime).toBeNull()
      expect(result.sources[0].sha256).toBe(hash(f.bytes))
      expect(result.sources[0].coverage[0].state).toBe('partial')
      expect(queryIndex({ ...f, stream: 'script-fix', search: 'panel' }).items).toHaveLength(1)
      expect(readFileSync(join(f.root, 'snapshot.json'), 'utf8')).toBe(f.bytes)
    } finally { rmSync(f.root, { recursive: true, force: true }) }
  })
  it('isolates malformed/hash-mismatched/traversing inputs without losing valid sources', async () => {
    const f = fixture()
    f.manifest.sources.push({ id: 'escape', type: 'item-snapshot', path: '../secret.json', sha256: 'a'.repeat(64) },
      { id: 'bad-hash', type: 'item-snapshot', path: 'snapshot.json', sha256: '0'.repeat(64) })
    try {
      const result = await rebuildIndex(f)
      expect(result.rejected).toHaveLength(2)
      expect(queryIndex(f).items).toHaveLength(2)
      expect(queryIndex(f).rejected).toHaveLength(2)
    } finally { rmSync(f.root, { recursive: true, force: true }) }
  })
  it('leaves prior index usable if a rebuild fails before publication', async () => {
    const f = fixture()
    try {
      await rebuildIndex(f)
      await expect(rebuildIndex({ ...f, fault: () => { throw new Error('interrupted') } })).rejects.toThrow('interrupted')
      expect(queryIndex(f).items).toHaveLength(2)
    } finally { rmSync(f.root, { recursive: true, force: true }) }
  })
  it('chooses latest actual observation once, retains revisions and exposes ambiguous ordering', async () => {
    const f = fixture()
    try {
      const snapshot = JSON.parse(f.bytes)
      snapshot.items = [{ ...snapshot.items[0], title: 'Later observed label', observedAt: '2026-10-27T00:00:00Z' }]
      const bytes = JSON.stringify(snapshot)
      writeFileSync(join(f.root, 'later.json'), bytes)
      f.manifest.sources.push({ id: 'later', type: 'item-snapshot', path: 'later.json', sha256: hash(bytes) })
      await rebuildIndex(f)
      const current = queryIndex(f).items.find(item => item.key === 'A')
      expect(queryIndex(f).items).toHaveLength(2)
      expect(current.title).toBe('Later observed label')
      expect(current.revisions).toHaveLength(2)
      snapshot.items[0].observedAt = null
      snapshot.items[0].metadata.observedDate = '2026-10-27'
      const unknown = JSON.stringify(snapshot)
      writeFileSync(join(f.root, 'later.json'), unknown)
      f.manifest.sources[1].sha256 = hash(unknown)
      await rebuildIndex(f)
      expect(queryIndex(f).items.find(item => item.key === 'A').revisionStatus).toBe('ambiguous')
    } finally { rmSync(f.root, { recursive: true, force: true }) }
  })

  it('rejects malformed/invalid rows and verifies upstream input hashes before indexing', async () => {
    const f = fixture()
    try {
      const snapshot = JSON.parse(f.bytes)
      snapshot.inputs = [{ path: 'upstream.json', sha256: '0'.repeat(64) }]
      writeFileSync(join(f.root, 'upstream.json'), '{}')
      const bytes = JSON.stringify(snapshot)
      writeFileSync(join(f.root, 'snapshot.json'), bytes)
      f.manifest.sources[0].sha256 = hash(bytes)
      const result = await rebuildIndex(f)
      expect(result.rejected).toEqual([{ id: 'audit', code: 'HASH_MISMATCH' }])
      expect(queryIndex(f).items).toHaveLength(0)
    } finally { rmSync(f.root, { recursive: true, force: true }) }
  })

})
