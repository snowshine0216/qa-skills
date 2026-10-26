import { mkdtempSync, realpathSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { acquireCandidates } from '../../lib/rca-candidates/acquire.mjs'
const setup = () => mkdtempSync(join(realpathSync(tmpdir()), 'rca-integrity-'))
const deps = { clock: () => '2026-10-26T04:00:00Z', request: async () => ({ issues: [] }), intake: async () => ({ status: 'indexed' }) }
test('verified replay rejects changed immutable snapshot and receipt binding before reacquisition', async () => {
  const root = setup()
  try {
    const result = await acquireCandidates({ captureId: 'binding' }, { fixtureRoot: root }, deps)
    const path = join(root, result.receiptPath), receipt = JSON.parse(readFileSync(path))
    writeFileSync(path, JSON.stringify({ ...receipt, captureId: 'some-other-capture' }))
    await expect(acquireCandidates({ captureId: 'binding' }, { fixtureRoot: root }, deps)).rejects.toThrow('INVALID_RECEIPT')
    writeFileSync(path, JSON.stringify(receipt))
    writeFileSync(join(root, result.snapshot.path), '{}')
    await expect(acquireCandidates({ captureId: 'binding' }, { fixtureRoot: root }, deps)).rejects.toThrow('HASH_MISMATCH')
  } finally { rmSync(root, { recursive: true, force: true }) }
})
test('references are confined, hash verified, and symlink guarded before network acquisition', async () => {
  const root = setup(), outside = setup()
  let calls = 0
  const request = async () => { calls += 1; return { issues: [] } }
  try {
    const first = await acquireCandidates({ captureId: 'first' }, { fixtureRoot: root }, deps)
    symlinkSync(outside, join(root, 'link'))
    await expect(acquireCandidates({ captureId: 'symlink', priorSnapshot: { path: 'link/snapshot.json', sha256: 'a'.repeat(64) } }, { fixtureRoot: root }, { ...deps, request })).rejects.toThrow('UNSAFE_SYMLINK')
    await expect(acquireCandidates({ captureId: 'hash', priorSnapshot: { path: first.snapshot.path, sha256: 'a'.repeat(64) } }, { fixtureRoot: root }, { ...deps, request })).rejects.toThrow('HASH_MISMATCH')
    await expect(acquireCandidates({ captureId: 'manifest', intakeManifest: { path: first.snapshot.path, sha256: 'a'.repeat(64) } }, { fixtureRoot: root }, { ...deps, request })).rejects.toThrow('HASH_MISMATCH')
    expect(calls).toBe(0)
  } finally { rmSync(root, { recursive: true, force: true }); rmSync(outside, { recursive: true, force: true }) }
})
test('a hash-verified forged prior cannot smuggle non-allowlisted fields into carried membership', async () => {
  const root = setup()
  try {
    const first = await acquireCandidates({ captureId: 'first' }, { fixtureRoot: root }, deps)
    const snapshot = JSON.parse(readFileSync(join(root, first.snapshot.path)))
    snapshot.rawCustomerFields = { customer: 'must never carry' }
    const bytes = JSON.stringify(snapshot), path = 'forged.json'
    writeFileSync(join(root, path), bytes)
    const { createHash } = await import('node:crypto')
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    await expect(acquireCandidates({ captureId: 'next', priorSnapshot: { path, sha256 } }, { fixtureRoot: root }, deps)).rejects.toThrow('INVALID_PRIOR_SNAPSHOT')
  } finally { rmSync(root, { recursive: true, force: true }) }
})
test('a prior selection window cannot hide customer values inside allowlisted metadata', async () => {
  const { assertCandidateSnapshot } = await import('../../lib/rca-candidates/schema.mjs')
  const root = setup()
  try {
    const result = await acquireCandidates({ captureId: 'first' }, { fixtureRoot: root }, {
      ...deps, request: async () => ({ issues: [{ id: '1', key: 'SYN-1', fields: { summary: 'Synthetic item' } }] }) })
    const snapshot = JSON.parse(readFileSync(join(root, result.snapshot.path)))
    snapshot.items[0].metadata.selectionWindow = { rawCustomerField: 'must never carry' }
    expect(() => assertCandidateSnapshot(snapshot)).toThrow('INVALID_PRIOR_SNAPSHOT')
  } finally { rmSync(root, { recursive: true, force: true }) }
})
test('last-good provenance accepts only a hash-bound source reference', async () => {
  const { assertCandidateSnapshot } = await import('../../lib/rca-candidates/schema.mjs')
  const root = setup()
  try {
    const result = await acquireCandidates({ captureId: 'first' }, { fixtureRoot: root }, deps)
    const snapshot = JSON.parse(readFileSync(join(root, result.snapshot.path)))
    snapshot.lastGoodSnapshot = { rawCustomerField: 'must never carry' }
    expect(() => assertCandidateSnapshot(snapshot)).toThrow('INVALID_PRIOR_SNAPSHOT')
  } finally { rmSync(root, { recursive: true, force: true }) }
})
