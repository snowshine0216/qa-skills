import { describe, expect, it } from 'vitest'
import { projectInventory } from '../lib/projectedInventory.mjs'

const draft = Object.freeze({
  artifact_id: 'draft:one', digest: 'sha256:new', status: 'draft', searchable: true,
  path: 'domain/one.md',
})

describe('projected inventory', () => {
  it('applies matching projected status and recomputes retrieval eligibility', () => {
    const [result] = projectInventory([draft], [{
      artifact_id: 'draft:one', artifact_digest: 'sha256:new',
      projected_status: 'changes-requested', comment: 'Correct the source.',
      actor: 'local-operator', updated_at: '2026-08-08T00:00:00.000Z', evidence_refs: ['review:receipt'],
    }])

    expect(result).toMatchObject({
      base_status: 'draft', status: 'changes-requested', searchable: false,
      latest_reason: 'Correct the source.', review_actor: 'local-operator',
      evidence_refs: ['review:receipt'],
    })
  })

  it('does not overlay an old digest', () => {
    const artifact = { ...draft, evidence_refs: ['artifact:receipt'] }
    const [result] = projectInventory([artifact], [{
      artifact_id: 'draft:one', artifact_digest: 'sha256:old', projected_status: 'rejected',
    }])

    expect(result).toMatchObject({ status: 'draft', searchable: true, evidence_refs: ['artifact:receipt'] })
  })

  it('preserves artifact evidence without a review projection', () => {
    const artifact = { ...draft, evidence_refs: ['artifact:receipt'] }
    const [result] = projectInventory([artifact])

    expect(result).toMatchObject({ evidence_refs: ['artifact:receipt'] })
  })

  it('does not let an empty matching snapshot erase immutable artifact evidence', () => {
    const artifact = { ...draft, evidence_refs: ['artifact:receipt'] }
    const [result] = projectInventory([artifact], [{
      artifact_id: artifact.artifact_id, artifact_digest: artifact.digest,
      projected_status: 'draft', evidence_refs: [],
    }])

    expect(result.evidence_refs).toEqual(['artifact:receipt'])
  })

  it('preserves unsupported source statuses and keeps them retrieval-ineligible', () => {
    const source = Object.freeze([
      Object.freeze({ artifact_id: 'system:current', digest: 'sha256:current', category: 'system', status: 'current' }),
      Object.freeze({ artifact_id: 'domain:future', digest: 'sha256:future', category: 'domain', status: 'future-status' }),
    ])

    const result = projectInventory(source)

    expect(result).toEqual([
      expect.objectContaining({ artifact_id: 'system:current', base_status: 'current', status: 'current', searchable: false }),
      expect.objectContaining({ artifact_id: 'domain:future', base_status: 'future-status', status: 'future-status', searchable: false }),
    ])
    expect(source).toEqual([
      { artifact_id: 'system:current', digest: 'sha256:current', category: 'system', status: 'current' },
      { artifact_id: 'domain:future', digest: 'sha256:future', category: 'domain', status: 'future-status' },
    ])
  })
})
