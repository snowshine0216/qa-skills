import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { applyRetention } from '../../lib/retention/index.mjs'
import {
  appendDeletionManifest,
  createDeletionManifest,
} from '../../lib/retention/deletion-manifest.mjs'

const NOW = '2026-08-14T00:00:00.000Z'
const DAY_MS = 24 * 60 * 60 * 1000
const daysBefore = (days) => new Date(Date.parse(NOW) - days * DAY_MS).toISOString()

const deleted = {
  id: 'trace-old',
  kind: 'sanitized-trace',
  eligibleAt: daysBefore(90),
  payload: {
    issueKey: 'BCDA-2',
    note: 'raw comment body about INC99999',
    comment: 'should never be copied',
  },
}

describe('deletion manifests', () => {
  it('records class, eligible range, counts, and hashes without deleted content', () => {
    const applied = applyRetention({ artifacts: [deleted], now: NOW })
    const manifest = createDeletionManifest(applied)

    expect(manifest.schemaVersion).toBe('customer-defect-triage/deletion-manifest/v1')
    expect(manifest.classes).toEqual([
      expect.objectContaining({
        class: 'detailed-sanitized',
        count: 1,
        eligibleRange: { start: deleted.eligibleAt, end: deleted.eligibleAt },
      }),
    ])
    expect(manifest.classes[0].hashes).toHaveLength(1)
    expect(manifest.classes[0].hashes[0]).toMatch(/^[a-f0-9]{64}$/)
    expect(JSON.stringify(manifest)).not.toContain('INC99999')
    expect(JSON.stringify(manifest)).not.toContain('raw comment')
    expect(JSON.stringify(manifest)).not.toContain('should never be copied')
    expect(JSON.stringify(manifest)).not.toMatch(/"body"|"comment"|"secret"/i)
  })

  it('appends manifests without rewriting earlier entries', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'retention-manifest-'))
    const path = join(dir, 'deletion-manifest.jsonl')
    const first = createDeletionManifest(applyRetention({ artifacts: [deleted], now: NOW }))
    const second = createDeletionManifest(applyRetention({
      artifacts: [{ ...deleted, id: 'later', eligibleAt: daysBefore(91) }],
      now: NOW,
    }))

    await appendDeletionManifest(path, first)
    const afterFirst = await readFile(path, 'utf8')
    await appendDeletionManifest(path, second)
    const afterSecond = await readFile(path, 'utf8')

    expect(afterFirst).toBe(`${JSON.stringify(first)}\n`)
    expect(afterSecond).toBe(`${JSON.stringify(first)}\n${JSON.stringify(second)}\n`)
    expect(afterSecond.startsWith(afterFirst)).toBe(true)
  })
})
