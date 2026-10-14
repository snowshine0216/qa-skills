import { test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { installation } from './fixtures/installation.mjs'
import { prepareOriginal, adoptionRequest, adoptPublic } from './fixtures/adoption.mjs'
import { compactPair, legacyInlinePair } from './fixtures/complete.mjs'
import { dispatch } from './fixtures/processes.mjs'
import { retain, retainFailure } from './fixtures/retain.mjs'

// Twelve public children at 20s each and 5s package-copy headroom.
test.each(['original', 'readable compact', 'legacy inline'])('%s complete public prose is adopted verbatim, reviewed and replayed', async mode => {
  const f = installation()
  try {
    const original = await prepareOriginal(f), authored = mode === 'original' ? original.original :
      mode === 'legacy inline' ? legacyInlinePair(original) : compactPair(original)
    const request = adoptionRequest(original.prepared, authored), adopted = adoptPublic(f, original.skill, request)
    retain('complete-'+mode, f, { ...original, authored, request, adopted })
    expect(adopted.commandReceipt.exit).toBe(0)
    expect(adopted.snapshot.documents.weekly.markdown).toBe(authored.weekly.markdown)
    expect(adopted.snapshot.documents.detail.markdown).toBe(authored.detail.markdown)
    expect(original.analytic.result.projection.quarters.Q3.eligible).toBe(1)
    expect(adopted.snapshot.projection.customerIssueIds).toEqual(original.prepared.snapshot.projection.customerIssueIds)
    expect(adopted.snapshot.projection.census.filter(row => row.unitId.startsWith('eligible-'))).toHaveLength(9)
    const reviewed = dispatch(f, original.skill, ['review'], { id: adopted.id, expectedRevision: adopted.headRevisionId,
      revisionId: adopted.resultRevisionId, digest: adopted.digest, sourceKey: 'known-fact-probe:review',
      reviewer: 'synthetic-reviewer', action: 'accept', reviewedAt: '2026-10-16T16:10:00+08:00', binding: adopted.binding })
    const read = dispatch(f, original.skill, ['read', '--id', adopted.id])
    const replay = adoptPublic(f, original.skill, request)
    expect(read.review.state).toBe('accepted')
    expect(readFileSync(read.artifacts.detail, 'utf8')).toBe(authored.detail.markdown)
    expect(replay.commandReceipt.exit).toBe(0)
    expect(replay.save.replay).toBe(true)
    expect(replay.headRevisionId).toBe(reviewed.headRevisionId)
    retain('complete-'+mode, f, { ...original, authored, request, adopted, reviewed, read, replay })
  } catch (error) { retainFailure('complete-'+mode+'-failure', f, error); throw error }
  finally { f.cleanup() }
}, 245000)
