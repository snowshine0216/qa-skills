import { describe, expect, test } from 'vitest'
import { validateEvidenceLineage } from '../../scripts/lib/evidence/evidenceLineage.mjs'
import { attachReview, artifact, bytes, evidenceLineageFixture, input, manifest, oid, sha, withDigest } from './fixtures/lineage.mjs'

describe('evidence lineage', () => {
  test('accepts an exact declared metadata-only change without historical coverage', () => {
    const value = evidenceLineageFixture(); const delta = value.deltas[0]; const path = 'docs/handoffs/stage-1.md'
    delta.changes[0].path = path
    delta.dispositions = [{ path, evidenceIds: [], classification: 'metadata-only', reason: 'handoff metadata only' }]
    value.authoritativeTransitions[0].changes = delta.changes; attachReview(value, delta)
    expect(validateEvidenceLineage({ ...value, metadataOnlyChanges: [path] }))
      .toMatchObject({ valid: true, affectedIds: [], issues: [] })
  })

  test('accepts a later delta that repeats an already declared metadata-only path', () => {
    const value = evidenceLineageFixture(); const first = value.deltas[0]; const path = 'docs/handoffs/stage-1.md'
    first.changes[0].path = path
    first.dispositions = [{ path, evidenceIds: [], classification: 'metadata-only', reason: 'handoff metadata only' }]
    value.authoritativeTransitions[0].changes = first.changes; attachReview(value, first)
    const laterChange = { ...first.changes[0], oldSha256: first.changes[0].newSha256, newSha256: sha('later metadata') }
    const laterBody = { sequence: 2, previousDigest: first.digest, from: first.to,
      to: { commit: oid('e'), tree: oid('f'), inventoryDigest: sha('inventory-c') }, changes: [laterChange],
      dispositions: [{ path, evidenceIds: [], classification: 'metadata-only', reason: 'same metadata path later' }],
      currentManifests: first.currentManifests, reruns: [], reused: first.reused,
      reviewer: { identity: 'reviewer-3', independent: true, decision: 'accepted' } }
    const later = withDigest(laterBody); value.deltas.push(later)
    value.authoritativeTransitions.push({ from: later.from, to: later.to, changes: later.changes })
    attachReview(value, later)
    expect(validateEvidenceLineage({ ...value, metadataOnlyChanges: [path] }))
      .toMatchObject({ valid: true, affectedIds: [], issues: [] })
  })

  test('rejects undeclared wrong-stage unknown-classification covered-path and manifest-affecting metadata-only dispositions', () => {
    const verify = ({ path = 'docs/uncovered.md', declaration = [path], classification = 'metadata-only', evidenceIds = [] }) => {
      const value = evidenceLineageFixture(); const delta = value.deltas[0]; delta.changes[0].path = path
      delta.dispositions = [{ path, evidenceIds, classification, reason: 'reviewed disposition' }]
      value.authoritativeTransitions[0].changes = delta.changes; attachReview(value, delta)
      expect(validateEvidenceLineage({ ...value, metadataOnlyChanges: declaration }).issues.map(row => row.code))
        .toContain('INVALID_IMPACT_DISPOSITION')
    }
    verify({ declaration: [] }); verify({ declaration: ['docs/other-stage.md'] })
    verify({ classification: 'documentation-only' }); verify({ path: 'docs/note.md' })
    verify({ path: 'src/agent.mjs' }); verify({ evidenceIds: ['automated'] })
  })

  test('requires the active-stage metadata-only declaration to match reviewed dispositions exactly', () => {
    const value = evidenceLineageFixture(); const delta = value.deltas[0]; const path = 'docs/uncovered.md'
    delta.changes[0].path = path; delta.dispositions = [{ path, evidenceIds: [], classification: 'metadata-only', reason: 'metadata' }]
    value.authoritativeTransitions[0].changes = delta.changes; attachReview(value, delta)
    expect(validateEvidenceLineage({ ...value, metadataOnlyChanges: [path, 'docs/unused.md'] }).issues.map(row => row.code))
      .toContain('INVALID_METADATA_ONLY_DECLARATION')
  })

  test('validates each rerun against its own intermediate manifest in a multi-delta chain', () => {
    const value = evidenceLineageFixture(); const old = value.currentManifests[0]; const middle = manifest('automated', [input('src/agent.mjs', 'middle')])
    const first = value.deltas[0]; const firstChange = { path: 'src/agent.mjs', oldPath: null, oldSha256: old.inputs[0].sha256,
      newSha256: middle.inputs[0].sha256, oldMode: '100644', newMode: '100644' }
    const firstBytes = bytes(JSON.stringify({ schema: 'cdt-evidence-receipt/v2', evidenceId: middle.evidenceId, manifestDigest: middle.digest }))
    const firstReceipt = artifact('receipts/middle.json', firstBytes); value.artifactsByHash.set(firstReceipt.sha256, firstBytes)
    Object.assign(first, { changes: [firstChange], dispositions: [{ path: firstChange.path, evidenceIds: ['automated'], reason: 'first input change' }],
      currentManifests: [middle, ...value.currentManifests.slice(1)], reruns: [{ evidenceId: 'automated', receipt: firstReceipt, manifestDigest: middle.digest }],
      reused: first.reused.filter(row => row.evidenceId !== 'automated') }); value.authoritativeTransitions[0].changes = first.changes; attachReview(value, first)
    const final = manifest('automated', [input('src/agent.mjs', 'final')]); const finalBytes = bytes(JSON.stringify({ schema: 'cdt-evidence-receipt/v2', evidenceId: final.evidenceId, manifestDigest: final.digest }))
    const finalReceipt = artifact('receipts/final.json', finalBytes); value.artifactsByHash.set(finalReceipt.sha256, finalBytes)
    const secondChange = { ...firstChange, oldSha256: middle.inputs[0].sha256, newSha256: final.inputs[0].sha256 }
    const secondBody = { sequence: 2, previousDigest: first.digest, from: first.to,
      to: { commit: oid('e'), tree: oid('f'), inventoryDigest: sha('inventory-c') }, changes: [secondChange],
      dispositions: [{ path: secondChange.path, evidenceIds: ['automated'], reason: 'second input change' }],
      currentManifests: [final, ...value.currentManifests.slice(1)], reruns: [{ evidenceId: 'automated', receipt: finalReceipt, manifestDigest: final.digest }],
      reused: first.reused, reviewer: { identity: 'reviewer-3', independent: true, decision: 'accepted' } }
    const second = withDigest(secondBody); value.deltas.push(second); value.authoritativeTransitions.push({ from: second.from, to: second.to, changes: second.changes })
    value.currentManifests = second.currentManifests; attachReview(value, second)
    expect(validateEvidenceLineage(value)).toMatchObject({ valid: true, affectedIds: ['automated'], issues: [] })
  })
})
