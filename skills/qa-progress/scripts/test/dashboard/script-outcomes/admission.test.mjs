import { it, expect } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, readFileSync, writeFileSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readLocalSource } from '../../../lib/dashboard/sync/local.mjs'
import { admitSources } from '../../../lib/dashboard/index.mjs'
import { row, artifact, proof } from './fixtures.mjs'
const window = { start: '2026-10-29T16:00:00Z', end: '2026-11-01T16:00:00Z' }
const read = (root, descriptor) => readLocalSource({ root, captured: { descriptor }, request: { window } })
const fixture = () => realpathSync(mkdtempSync(join(tmpdir(), 'script-admission-')))
it('real supplied reader admits no-PR verified fixed, unfiled product and flaky outcomes with exact tuple identity', async () => {
  const root = fixture()
  try {
    const source = artifact(root, 'supplied', [row('TC-fixed', { outcome: 'fixed', rerunEvidence: proof(root) }),
      row('TC-product', { class: 'product', reason: 'needs-product-fix' }), row('TC-flaky', { class: 'flaky', outcome: 'blocked', reason: 'flaky-after-fix' })])
    const original = readFileSync(join(root, source.path))
    const result = await read(root, source)
    expect(result.source.items).toHaveLength(3)
    expect(result.source.items[0]).toMatchObject({ id: 'script:["synthetic-job","10","TC-fixed"]', eventTime: window.start,
      script: { proof: { state: 'qualified' }, prRef: null } })
    expect(result.source.items[1].script).toMatchObject({ defect: 'not-filed', value: { class: 'product' } })
    expect(result.source.items[2].script).toMatchObject({ raw: { class: 'flaky' }, value: { class: 'environment' } })
    expect(result.source.inputs).toHaveLength(3)
    expect((await admitSources(root, [source])).accepted[0]).toEqual(result.source)
    expect(readFileSync(join(root, source.path))).toEqual(original)
  } finally { rmSync(root, { recursive: true, force: true }) }
})
it('quarantines every duplicate including different spec files and invalid times, retaining independent and untimed members', async () => {
  const root = fixture()
  try {
    const source = artifact(root, 'mixed', [row('dup'), row('dup', { specFile: 'other.js' }), row('bad', { at: '2026-02-30T00:00:00Z' }), row('good'), row('untimed', { at: null })])
    const result = await read(root, source)
    expect(result.source.items.map(item => item.key)).toEqual(['good', 'untimed'])
    expect(result.receipt.rejectedMembers.map(item => item.index)).toEqual([0, 1, 2])
    expect(result.receipt.untimedIds).toHaveLength(1)
    const empty = await read(root, artifact(root, 'empty', [row('bad', { at: '2026-10-30' })]))
    expect(empty.partial).toBe(true)
    expect(empty.source.items).toHaveLength(0)
  } finally { rmSync(root, { recursive: true, force: true }) }
})
it('verifies all original proof dependencies before salvage, even for invalid rows', async () => {
  const root = fixture()
  try {
    const evidence = proof(root)
    const source = artifact(root, 'unsafe', [row('', { rerunEvidence: evidence }), row('good')])
    writeFileSync(join(root, evidence.runs[0].evidence.path), '{}')
    await expect(read(root, source)).rejects.toThrow('HASH_MISMATCH')
    const unknown = artifact(root, 'unknown', [], { schema: 'unknown' })
    await expect(read(root, unknown)).rejects.toThrow('UNSUPPORTED_SOURCE_SCHEMA')
    const link = artifact(root, 'link', [row('good')]); rmSync(join(root, link.path)); symlinkSync('unknown.json', join(root, link.path))
    await expect(read(root, link)).rejects.toThrow()
  } finally { rmSync(root, { recursive: true, force: true }) }
})
