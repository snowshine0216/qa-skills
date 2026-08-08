import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { projectInventory } from '../lib/projectedInventory.mjs'
import { rebuildReviewState, reduceReviewState } from '../lib/reviewStateProjection.mjs'

const artifactDigest = `sha256:${'a'.repeat(64)}`
const artifact = { artifact_id: 'draft:one', digest: artifactDigest, status: 'draft' }
const event = { schema_version: 1, event_id: 'review:1', type: 'review.change-requested', status: 'changes-requested', artifact_id: 'draft:one', artifact_digest: artifactDigest, actor: 'reviewer', created_at: '2026-08-07T00:00:00Z', comment: 'Add evidence.', evidence_refs: ['evidence:1'] }

describe('digest-bound review state projection', () => {
  it('reduces transitions only and ignores stale digests', () => {
    expect(reduceReviewState({ artifact, events: [{ ...event, artifact_digest: 'sha256:old' }, { ...event, type: 'feedback.created' }] })).toMatchObject({ projected_status: 'draft', latest_event_id: null })
    expect(reduceReviewState({ artifact, events: [event] })).toMatchObject({ projected_status: 'changes-requested', latest_event_id: 'review:1' })
  })

  it('rejects unsupported event schemas', () => {
    expect(() => reduceReviewState({ artifact, events: [{ ...event, schema_version: 3 }] })).toThrow('Unsupported')
  })

  it('validates feedback and preview schemas before treating them as status-neutral', () => {
    expect(() => reduceReviewState({ artifact, events: [{ ...event, type: 'feedback.created', schema_version: 3 }] })).toThrow('Unsupported')
    expect(() => reduceReviewState({ artifact, events: [{ ...event, type: 'artifact.previewed', schema_version: 3 }] })).toThrow('Unsupported')
  })

  it('writes deterministic projection bytes', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-state-'))
    const outputPath = join(root, 'current.json')
    const first = await rebuildReviewState({ inventory: [artifact], journal: [event], outputPath })
    const initial = await readFile(outputPath, 'utf8')
    const second = await rebuildReviewState({ inventory: [artifact], journal: [event], outputPath })
    expect(await readFile(outputPath, 'utf8')).toBe(initial)
    expect(second.digest).toBe(first.digest)
  })

  it('rejects a malformed digest before writing a persisted projection', async () => {
    const root = await mkdtemp(join(tmpdir(), 'review-state-invalid-'))
    const outputPath = join(root, 'current.json')

    await expect(rebuildReviewState({
      inventory: [{ ...artifact, digest: 'sha256:short' }], journal: [], outputPath,
    })).rejects.toMatchObject({
      code: 'REVIEW_STATE_PROJECTION_INVALID',
      message: expect.stringMatching(/canonical sha-256/i),
    })
    await expect(readFile(outputPath, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('preserves the artifact source path for a processor snapshot', async () => {
    const proposal = { artifact_id: 'proposal:one', digest: 'sha256:one', status: 'staged', path: 'staging/one.json' }
    const state = await rebuildReviewState({ inventory: [proposal], journal: [{ ...event, type: 'review.approved', artifact_id: proposal.artifact_id, artifact_digest: proposal.digest }] })
    expect(state.projection[0]).toMatchObject({ source_path: 'staging/one.json', projected_status: 'needs-process' })
  })

  it('preserves deduplicated artifact and exact-digest review evidence through rebuild and projection', async () => {
    const source = { ...artifact, evidence_refs: ['artifact:receipt', 'shared:receipt'] }
    const review = { ...event, evidence_refs: ['shared:receipt', 'review:receipt'] }

    const rebuilt = await rebuildReviewState({ inventory: [source], journal: [review] })
    const [projected] = projectInventory([source], rebuilt.projection)

    expect(projected.evidence_refs).toEqual(['artifact:receipt', 'shared:receipt', 'review:receipt'])
  })

  it('omits unsupported source statuses from the rebuildable review projection', async () => {
    const inventory = [
      artifact,
      { artifact_id: 'system:current', digest: 'sha256:current', status: 'current', category: 'system' },
      { artifact_id: 'domain:future', digest: 'sha256:future', status: 'future-status', category: 'domain' },
    ]

    const state = await rebuildReviewState({ inventory, journal: [] })

    expect(state.projection.map(record => record.artifact_id)).toEqual(['draft:one'])
    expect(state.diagnostics.records).toBe(1)
  })
})
