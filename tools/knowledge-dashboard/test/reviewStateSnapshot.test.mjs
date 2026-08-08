import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { readReviewStateSnapshot } from '../lib/reviewStateSnapshot.mjs'

const roots = []
const snapshot = records => ({ schema_version: 1, records })
const validRecord = Object.freeze({
  artifact_id: 'domain:one', artifact_digest: `sha256:${'a'.repeat(64)}`, projected_status: 'draft',
})
const temporaryFile = async () => {
  const root = await mkdtemp(join(tmpdir(), 'review-state-snapshot-'))
  roots.push(root)
  return join(root, 'current.json')
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

describe('review-state snapshot file boundary', () => {
  it('fails closed with path context when the snapshot file is absent', async () => {
    const path = await temporaryFile()

    await expect(readReviewStateSnapshot(path)).rejects.toMatchObject({
      code: 'REVIEW_STATE_PROJECTION_MISSING',
      path,
      cause: expect.objectContaining({ code: 'ENOENT' }),
      message: expect.stringContaining(path),
    })
  })

  it('surfaces malformed JSON instead of treating it as an absent snapshot', async () => {
    const path = await temporaryFile()
    await writeFile(path, '{not json')

    await expect(readReviewStateSnapshot(path)).rejects.toThrow(SyntaxError)
  })

  it.each([
    ['absent records', { schema_version: 1 }],
    ['object records', snapshot({ artifact: validRecord })],
    ['null records', snapshot(null)],
  ])('rejects %s at the effectful file boundary', async (_label, payload) => {
    const path = await temporaryFile()
    await writeFile(path, JSON.stringify(payload))

    await expect(readReviewStateSnapshot(path)).rejects.toMatchObject({ code: 'REVIEW_STATE_PROJECTION_INVALID' })
  })

  it.each([
    ['unsupported schema', { schema_version: 2, records: [] }, /unsupported.*schema/i],
    ['non-object record', snapshot([null]), /records must be objects/i],
    ['missing record identity', snapshot([{ ...validRecord, artifact_id: '' }]), /artifact_id is required/i],
    ['unsupported projected status', snapshot([{ ...validRecord, projected_status: 'future-status' }]), /unsupported projected status/i],
    ['non-array evidence references', snapshot([{ ...validRecord, evidence_refs: 'review:receipt' }]), /evidence_refs must be an array/i],
    ['non-string evidence reference', snapshot([{ ...validRecord, evidence_refs: ['review:receipt', 42] }]), /evidence_refs must contain strings/i],
  ])('rejects %s without accepting an invalid projection', async (_label, payload, message) => {
    const path = await temporaryFile()
    await writeFile(path, JSON.stringify(payload))

    await expect(readReviewStateSnapshot(path)).rejects.toMatchObject({
      code: 'REVIEW_STATE_PROJECTION_INVALID', message: expect.stringMatching(message),
    })
  })

  it.each([
    ['a truncated digest', 'sha256:abc'],
    ['uppercase hexadecimal', `sha256:${'A'.repeat(64)}`],
    ['a missing algorithm prefix', 'a'.repeat(64)],
  ])('rejects %s at the persisted snapshot boundary', async (_label, artifactDigest) => {
    const path = await temporaryFile()
    await writeFile(path, JSON.stringify(snapshot([{ ...validRecord, artifact_digest: artifactDigest }])))

    await expect(readReviewStateSnapshot(path)).rejects.toMatchObject({
      code: 'REVIEW_STATE_PROJECTION_INVALID',
      message: expect.stringMatching(/domain:one.*canonical sha-256/i),
    })
  })

  it('rejects a conflicting trailing duplicate before it can reopen retrieval', async () => {
    const path = await temporaryFile()
    await writeFile(path, JSON.stringify(snapshot([
      { ...validRecord, projected_status: 'rejected' },
      { ...validRecord, projected_status: 'draft' },
    ])))

    await expect(readReviewStateSnapshot(path)).rejects.toMatchObject({
      code: 'REVIEW_STATE_PROJECTION_INVALID',
      message: expect.stringMatching(/duplicate.*domain:one.*sha256:/i),
    })
  })

  it('copies and freezes the evidence reference array without mutating parsed record data', async () => {
    const path = await temporaryFile()
    const evidenceRefs = ['review:receipt', 'feedback:receipt']
    await writeFile(path, JSON.stringify(snapshot([{ ...validRecord, evidence_refs: evidenceRefs }])) )

    const result = await readReviewStateSnapshot(path)
    const [record] = result.records

    expect(record.evidence_refs).toEqual(evidenceRefs)
    expect(record.evidence_refs).not.toBe(evidenceRefs)
    expect(Object.isFrozen(record)).toBe(true)
    expect(Object.isFrozen(record.evidence_refs)).toBe(true)
    expect(() => record.evidence_refs.push('late:mutation')).toThrow(TypeError)
    expect(record.evidence_refs).toEqual(evidenceRefs)
  })
})
