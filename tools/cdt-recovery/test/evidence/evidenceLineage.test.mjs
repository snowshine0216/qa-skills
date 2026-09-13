import { createHash } from 'node:crypto'
import { describe, expect, test } from 'vitest'
import { canonicalValueDigest } from '../../scripts/lib/contract/dispatch.mjs'
import { resolveEvidenceInputs } from '../../scripts/lib/evidence/inputManifest.mjs'
import { validateEvidenceLineage } from '../../scripts/lib/evidence/evidenceLineage.mjs'

const sha = value => createHash('sha256').update(value).digest('hex')
const oid = value => value.repeat(40)
const bytes = value => Buffer.from(value)
const artifact = (path, value) => ({ path, sha256: sha(bytes(value)) })
const input = (path, value, mode = '100644', kind = 'file') => ({ path, sha256: sha(bytes(value)), mode, kind })
const env = Object.fromEntries(['command', 'config', 'runtime', 'toolchain', 'fixtures', 'schema', 'claim']
  .map(name => [`${name}Digest`, sha(name)]))
const manifest = (evidenceId, inputs) => resolveEvidenceInputs({ evidenceId, declaredInputs: inputs,
  authoritativeSnapshot: { inputs }, environment: env }).manifest
const withDigest = value => ({ ...value, digest: canonicalValueDigest(value) })
const withoutDigest = value => Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'digest'))
const reviewCore = delta => ({ ...withoutDigest(delta), reviewer: Object.fromEntries(Object.entries(delta.reviewer)
  .filter(([key]) => key !== 'report')) })
const attachReview = (value, delta, override = {}) => {
  const body = { schema: 'cdt-evidence-delta-review/v2', identity: delta.reviewer.identity,
    independent: delta.reviewer.independent, decision: delta.reviewer.decision,
    reviewedDeltaDigest: canonicalValueDigest(reviewCore(delta)), ...override }
  const reviewBytes = bytes(JSON.stringify(body)); const report = artifact(`reviews/delta-${delta.sequence}.json`, reviewBytes)
  delta.reviewer.report = report; delta.digest = canonicalValueDigest(withoutDigest(delta)); value.artifactsByHash.set(report.sha256, reviewBytes)
}

const fixture = () => {
  const automated = manifest('automated', [input('src/agent.mjs', 'agent')])
  const visual = manifest('visual', [input('ui/view.mjs', 'view'), input('fixtures/view.json', '{}')])
  const installation = manifest('installation', [input('personal/install.mjs', 'install', '100755')])
  const acceptanceBytes = bytes('accepted image'); const acceptanceRefs = [{ path: 'acceptance.png', sha256: sha(acceptanceBytes) }]
  const candidate = { commit: oid('a'), tree: oid('b') }
  const baselineReceipts = Object.fromEntries([automated, visual, installation].map(row => {
    const value = bytes(JSON.stringify({ schema: 'cdt-evidence-receipt/v2', evidenceId: row.evidenceId,
      manifestDigest: row.digest }))
    return [row.evidenceId, { ref: { path: `receipts/${row.evidenceId}.json`, sha256: sha(value) }, value }]
  }))
  const baselineBody = { schema: 'cdt-evidence-baseline/v2', candidate, inventoryDigest: sha('inventory-a'),
    manifests: [automated, visual, installation], acceptanceRefs,
    evidence: [automated, visual, installation].map(row => ({ evidenceId: row.evidenceId,
      manifestDigest: row.digest, receipt: baselineReceipts[row.evidenceId].ref,
      acceptanceRefs: row.evidenceId === 'visual' ? acceptanceRefs : [] })),
    coverage: [{ path: 'docs/note.md', evidenceIds: [] }, { path: 'src/agent.mjs', evidenceIds: ['automated'] }] }
  const baselineBytes = bytes(JSON.stringify(baselineBody))
  const baseline = { artifact: { path: 'baseline.json', sha256: sha(baselineBytes) }, candidate,
    manifests: baselineBody.manifests, acceptanceRefs }
  const docChange = { path: 'docs/note.md', oldPath: null, oldSha256: sha('old doc'), newSha256: sha('new doc'),
    oldMode: '100644', newMode: '100644' }
  const receipts = {
    automated: baselineReceipts.automated.ref,
    visual: baselineReceipts.visual.ref,
    installation: baselineReceipts.installation.ref,
  }
  const deltaBody = { sequence: 1, previousDigest: baseline.artifact.sha256,
    from: { commit: oid('a'), tree: oid('b'), inventoryDigest: sha('inventory-a') },
    to: { commit: oid('c'), tree: oid('d'), inventoryDigest: sha('inventory-b') }, changes: [docChange],
    dispositions: [{ path: docChange.path, evidenceIds: [], reason: 'documentation has no evidence dependency' }], reruns: [], currentManifests: [automated, visual, installation],
    reused: [automated, visual, installation].map(row => ({ evidenceId: row.evidenceId, receipt: receipts[row.evidenceId],
      manifestDigest: row.digest, acceptanceRefs: row.evidenceId === 'visual' ? baseline.acceptanceRefs : [] })),
    reviewer: { identity: 'reviewer-2', independent: true, decision: 'accepted' } }
  const delta = withDigest(deltaBody)
  const artifactValues = new Map([[baseline.artifact.sha256, baselineBytes], [baseline.acceptanceRefs[0].sha256, acceptanceBytes],
    ...Object.values(baselineReceipts).map(row => [row.ref.sha256, row.value])])
  const transition = { from: delta.from, to: delta.to, changes: delta.changes }
  const value = { baseline, deltas: [delta], artifactsByHash: artifactValues, authoritativeTransitions: [transition],
    currentManifests: [automated, visual, installation] }; attachReview(value, delta); return value
}

describe('evidence input identities', () => {
  test('builds a canonical manifest only from a complete authoritative snapshot', () => {
    const declared = [input('z.txt', 'z'), input('a.sh', 'a', '100755')]
    const resolved = resolveEvidenceInputs({ evidenceId: 'A1', declaredInputs: declared,
      authoritativeSnapshot: { inputs: [...declared].reverse() }, environment: env })
    expect(resolved.issues).toEqual([])
    expect(resolved.manifest.inputs.map(row => row.path)).toEqual(['a.sh', 'z.txt'])
    expect(resolved.manifest.digest).toMatch(/^[a-f0-9]{64}$/)
    expect(resolveEvidenceInputs({ evidenceId: 'A1', declaredInputs: declared.slice(1),
      authoritativeSnapshot: { inputs: declared }, environment: env }).manifest).toBeNull()
    expect(() => resolveEvidenceInputs({ evidenceId: 'A1', declaredInputs: [null],
      authoritativeSnapshot: { inputs: declared }, environment: env })).not.toThrow()
  })
})

describe('evidence lineage', () => {
  test('docs-only delta reuses unchanged evidence and rejects incomplete lineage', () => {
    const value = fixture(); const result = validateEvidenceLineage(value)
    expect(result).toMatchObject({ valid: true, affectedIds: [], issues: [] })
    expect(result.effectiveEvidence.map(row => row.evidenceId)).toEqual(['automated', 'installation', 'visual'])

    const changed = fixture(); changed.deltas[0].changes[0].path = 'src/agent.mjs'
    expect(validateEvidenceLineage(changed).valid).toBe(false)

    const unknown = fixture(); unknown.deltas[0].dispositions = []
    expect(validateEvidenceLineage(unknown).valid).toBe(false)

    const tampered = fixture(); tampered.deltas[0].reviewer.identity = 'changed'
    expect(validateEvidenceLineage(tampered).valid).toBe(false)

    const reordered = fixture(); reordered.deltas[0].sequence = 2
    expect(validateEvidenceLineage(reordered).valid).toBe(false)

    const missingBytes = fixture(); missingBytes.artifactsByHash.delete(missingBytes.baseline.artifact.sha256)
    expect(validateEvidenceLineage(missingBytes).valid).toBe(false)
  })

  test('accepts an exact provenance-only delta after unchanged captured bytes are committed', () => {
    const value = fixture(); const delta = value.deltas[0]
    delta.changes = []; delta.dispositions = []; value.authoritativeTransitions[0].changes = []
    attachReview(value, delta)
    expect(validateEvidenceLineage(value)).toMatchObject({ valid: true, affectedIds: [], issues: [] })
  })

  test('accepts a replacement receipt for an affected manifest and rejects forged reuse', () => {
    const value = fixture(); const old = value.currentManifests[0]
    const current = manifest('automated', [input('src/agent.mjs', 'changed')]); value.currentManifests[0] = current
    const change = { path: 'src/agent.mjs', oldPath: null, oldSha256: old.inputs[0].sha256,
      newSha256: current.inputs[0].sha256, oldMode: '100644', newMode: '100644' }
    const delta = value.deltas[0]; delta.changes = [change]
    delta.dispositions = [{ path: change.path, evidenceIds: ['automated'], reason: 'agent dependency changed' }]
    delta.reused = delta.reused.filter(row => row.evidenceId !== 'automated')
    const rerunBytes = bytes(JSON.stringify({ schema: 'cdt-evidence-receipt/v2', evidenceId: 'automated',
      manifestDigest: current.digest })); const receipt = { path: 'receipts/automated-2.json', sha256: sha(rerunBytes) }
    value.artifactsByHash.set(receipt.sha256, rerunBytes)
    delta.reruns = [{ evidenceId: 'automated', receipt, manifestDigest: current.digest }]
    delta.currentManifests = value.currentManifests; attachReview(value, delta)
    value.authoritativeTransitions[0].changes = delta.changes
    expect(validateEvidenceLineage(value)).toMatchObject({ valid: true, affectedIds: ['automated'] })

    const forged = structuredClone({ ...value, artifactsByHash: undefined }); forged.artifactsByHash = value.artifactsByHash
    forged.deltas[0].reruns = []; forged.deltas[0].reused.push({ evidenceId: 'automated', receipt,
      manifestDigest: old.digest, acceptanceRefs: [] })
    forged.deltas[0].digest = canonicalValueDigest(Object.fromEntries(Object.entries(forged.deltas[0]).filter(([key]) => key !== 'digest')))
    expect(validateEvidenceLineage(forged).valid).toBe(false)
  })

  test('rejects a hash-valid report whose actual decision and reviewer do not match the delta', () => {
    const value = fixture(); attachReview(value, value.deltas[0], { identity: 'other-reviewer', decision: 'rejected' })
    expect(validateEvidenceLineage(value).valid).toBe(false)
  })

  test('reruns an environment-only manifest change without inventing a file change', () => {
    const value = fixture(); const previous = value.currentManifests[0]
    const environment = { ...env, runtimeDigest: sha('new runtime') }
    const current = resolveEvidenceInputs({ evidenceId: previous.evidenceId, declaredInputs: previous.inputs,
      authoritativeSnapshot: { inputs: previous.inputs }, environment }).manifest
    value.currentManifests[0] = current; const delta = value.deltas[0]; delta.changes = []; delta.dispositions = []
    delta.currentManifests = value.currentManifests; delta.reused = delta.reused.filter(row => row.evidenceId !== current.evidenceId)
    const receiptBytes = bytes(JSON.stringify({ schema: 'cdt-evidence-receipt/v2', evidenceId: current.evidenceId, manifestDigest: current.digest }))
    const receipt = artifact('receipts/environment-rerun.json', receiptBytes); value.artifactsByHash.set(receipt.sha256, receiptBytes)
    delta.reruns = [{ evidenceId: current.evidenceId, receipt, manifestDigest: current.digest }]
    value.authoritativeTransitions[0].changes = []; attachReview(value, delta)
    expect(validateEvidenceLineage(value)).toMatchObject({ valid: true, affectedIds: ['automated'], issues: [] })
  })

  test('binds reused acceptance to the same evidence claim', () => {
    const value = fixture(); value.deltas[0].reused.find(row => row.evidenceId === 'automated').acceptanceRefs = value.baseline.acceptanceRefs
    attachReview(value, value.deltas[0]); expect(validateEvidenceLineage(value).valid).toBe(false)
  })

  test('validates each rerun against its own intermediate manifest in a multi-delta chain', () => {
    const value = fixture(); const old = value.currentManifests[0]; const middle = manifest('automated', [input('src/agent.mjs', 'middle')])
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

  test.each([
    ['endpoint discontinuity', value => {
      value.deltas[0].from.commit = oid('9'); value.authoritativeTransitions[0].from = value.deltas[0].from
    }],
    ['non-independent reviewer', value => { value.deltas[0].reviewer.independent = false }],
    ['uncovered path', value => {
      value.deltas[0].changes[0].path = 'unknown/new.txt'; value.deltas[0].dispositions[0].path = 'unknown/new.txt'
      value.authoritativeTransitions[0].changes = value.deltas[0].changes
    }],
    ['free caller manifest', value => {
      value.baseline.manifests[0] = manifest('automated', [input('src/agent.mjs', 'forged')])
    }],
    ['replacement receipt presented as reuse', value => {
      const row = value.deltas[0].reused[0]
      const replacement = bytes(JSON.stringify({ schema: 'cdt-evidence-receipt/v2', evidenceId: row.evidenceId,
        manifestDigest: row.manifestDigest })); row.receipt = { path: 'receipts/replacement.json', sha256: sha(replacement) }
      value.artifactsByHash.set(row.receipt.sha256, replacement)
    }],
  ])('rejects %s even when the delta digest and caller facts are self-consistent', (_label, mutate) => {
    const value = fixture(); mutate(value)
    value.deltas[0].digest = canonicalValueDigest(Object.fromEntries(Object.entries(value.deltas[0])
      .filter(([key]) => key !== 'digest')))
    expect(validateEvidenceLineage(value).valid).toBe(false)
  })
})
