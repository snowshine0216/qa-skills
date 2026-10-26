import { it, expect } from 'vitest'
import { mkdtempSync, realpathSync, writeFileSync, readFileSync, symlinkSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { rebuildIndex } from '../../lib/dashboard/index.mjs'
import { sha256 } from '../../lib/dashboard/source.mjs'
it('isolates malformed JSON, invalid event times and symlinks with bounded non-sensitive rejection codes', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'review-inputs-')))
  const inputs = [
    ['malformed', '{"password":"never-print-this",'],
    ['bad-event', JSON.stringify({ schema: 'qa-progress-review-items/v1', observedAt: '2026-10-26T00:00:00Z', sourceRef: 'test',
      items: [{ id: 'bad', stream: 'rtt', kind: 'membership', key: 'B', eventTime: 'not-a-time' }] })],
  ]
  try {
    for (const [id, bytes] of inputs) writeFileSync(join(root, `${id}.json`), bytes)
    symlinkSync(join(root, 'bad-event.json'), join(root, 'link.json'))
    const sources = inputs.map(([id, bytes]) => ({ id, type: 'item-snapshot', path: `${id}.json`, sha256: sha256(bytes) }))
    sources.push({ ...sources[1], id: 'symlink', path: 'link.json' })
    const result = await rebuildIndex({ root, dbPath: join(root, 'review.sqlite'), manifest: { schema: 'qa-progress-dashboard-intake/v1', sources } })
    expect(result.accepted).toBe(0)
    expect(result.rejected.map(item => item.code)).toEqual(['INVALID_ITEM', 'MALFORMED_SOURCE', 'UNSAFE_SYMLINK'])
    expect(JSON.stringify(result)).not.toContain('never-print-this')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

it('admits explicitly hash-bound sanitized Markdown evidence without crawling its links', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'review-markdown-')))
  try {
    writeFileSync(join(root, 'audit.md'), '# Retained lineage\nTwo retest dossiers; counts unknown.\n')
    const bytes = JSON.stringify({ schema: 'qa-progress-review-items/v1', observedAt: '2026-10-26T00:00:00Z', sourceRef: 'audit', items: [],
      inputs: [{ path: 'audit.md', sha256: sha256('# Retained lineage\nTwo retest dossiers; counts unknown.\n') }] })
    writeFileSync(join(root, 'snapshot.json'), bytes)
    const result = await rebuildIndex({ root, dbPath: join(root, 'index.sqlite'), manifest: { schema: 'qa-progress-dashboard-intake/v1',
      sources: [{ id: 'markdown', type: 'item-snapshot', path: 'snapshot.json', sha256: sha256(bytes) }] } })
    expect(result.rejected).toEqual([])
  } finally { rmSync(root, { recursive: true, force: true }) }
})
it('accepts precise provider timestamps with compact numeric offsets while preserving their bytes', async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'review-offset-')))
  try {
    const bytes = JSON.stringify({ schema: 'qa-progress-review-items/v1', observedAt: '2026-10-26T00:00:00Z', sourceRef: 'Jira', items: [
      { id: 'SYN-1', key: 'SYN-1', kind: 'jira-defect', stream: 'feature-testing', eventTime: '2026-10-20T21:54:58.199-0400' }] })
    writeFileSync(join(root, 'snapshot.json'), bytes)
    const result = await rebuildIndex({ root, dbPath: join(root, 'index.sqlite'), manifest: { schema: 'qa-progress-dashboard-intake/v1',
      sources: [{ id: 'offset', type: 'item-snapshot', path: 'snapshot.json', sha256: sha256(bytes) }] } })
    expect(result.rejected).toEqual([])
    expect(readFileSync(join(root, 'snapshot.json'), 'utf8')).toBe(bytes)
  } finally { rmSync(root, { recursive: true, force: true }) }
})
