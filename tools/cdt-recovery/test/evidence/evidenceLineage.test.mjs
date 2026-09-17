import { describe, expect, test } from 'vitest'
import { canonicalValueDigest } from '../../scripts/lib/contract/dispatch.mjs'
import { resolveEvidenceInputs } from '../../scripts/lib/evidence/inputManifest.mjs'
import { validateEvidenceLineage } from '../../scripts/lib/evidence/evidenceLineage.mjs'
import { composeReceipts, readLineageArtifacts, validateLineageClosure } from '../../scripts/lib/evidence/gateClosure.mjs'
import { validateReceipts } from '../../scripts/lib/evidence/receipts.mjs'
import { artifact, attachReview, bytes, evidenceLineageFixture, env, input, manifest, oid, sha } from './fixtures/lineage.mjs'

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
  test('v2 composition preserves accepted limitation and its exact acceptance refs', () => {
    const acceptedLimitation = { schema: 'cdt-stage-evidence-limitation/v1', evidenceId: 'A7.2' }
    const acceptanceRefs = [artifact('decision.json', 'decision'), artifact('attempt.json', 'attempt')]
    const wrapper = { schema: 'cdt-evidence-receipt/v2', evidenceId: 'A7.2',
      evidence: { evidenceId: 'A7.2', technicalStatus: 'failed', acceptedLimitation } }
    const wrapperBytes = bytes(JSON.stringify(wrapper)); const receipt = { path: 'receipts/a72.json', sha256: sha(wrapperBytes) }
    const result = composeReceipts([{ evidenceId: 'A7.2', receipt, acceptanceRefs }],
      new Map([[receipt.path, wrapperBytes]]), () => null, '7')
    expect(result.testRuns).toEqual([{ ...wrapper.evidence, acceptanceRefs }])
  })

  test('docs-only delta reuses unchanged evidence and rejects incomplete lineage', () => {
    const value = evidenceLineageFixture(); const result = validateEvidenceLineage(value)
    expect(result).toMatchObject({ valid: true, affectedIds: [], issues: [] })
    expect(result.effectiveEvidence.map(row => row.evidenceId)).toEqual(['automated', 'installation', 'visual'])
    const changed = evidenceLineageFixture(); changed.deltas[0].changes[0].path = 'src/agent.mjs'
    expect(validateEvidenceLineage(changed).valid).toBe(false)
    const unknown = evidenceLineageFixture(); unknown.deltas[0].dispositions = []
    expect(validateEvidenceLineage(unknown).valid).toBe(false)
    const tampered = evidenceLineageFixture(); tampered.deltas[0].reviewer.identity = 'changed'
    expect(validateEvidenceLineage(tampered).valid).toBe(false)
    const reordered = evidenceLineageFixture(); reordered.deltas[0].sequence = 2
    expect(validateEvidenceLineage(reordered).valid).toBe(false)
    const missingBytes = evidenceLineageFixture(); missingBytes.artifactsByHash.delete(missingBytes.baseline.artifact.sha256)
    expect(validateEvidenceLineage(missingBytes).valid).toBe(false)
  })

  test('accepts an exact provenance-only delta after unchanged captured bytes are committed', () => {
    const value = evidenceLineageFixture(); const delta = value.deltas[0]
    delta.changes = []; delta.dispositions = []; value.authoritativeTransitions[0].changes = []
    attachReview(value, delta)
    expect(validateEvidenceLineage(value)).toMatchObject({ valid: true, affectedIds: [], issues: [] })
  })

  test('accepts a replacement receipt for an affected manifest and rejects forged reuse', () => {
    const value = evidenceLineageFixture(); const old = value.currentManifests[0]
    const current = manifest('automated', [input('src/agent.mjs', 'changed')]); value.currentManifests[0] = current
    const change = { path: 'src/agent.mjs', oldPath: null, oldSha256: old.inputs[0].sha256, newSha256: current.inputs[0].sha256, oldMode: '100644', newMode: '100644' }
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

  test('validates loads and composes Stage7 rerun acceptance refs before receipt acceptance', () => {
    const value = evidenceLineageFixture(); const old = value.currentManifests[0]
    const current = manifest('automated', [input('src/agent.mjs', 'accepted-limit')]); value.currentManifests[0] = current
    const change = { path: 'src/agent.mjs', oldPath: null, oldSha256: old.inputs[0].sha256,
      newSha256: current.inputs[0].sha256, oldMode: '100644', newMode: '100644' }
    const refs = [artifact('accepted/decision.json', 'decision'), artifact('accepted/attempt.json', 'attempt')]
    const limitation = { schema: 'cdt-stage-evidence-limitation/v1', stageId: '7', evidenceId: 'automated', decisionArtifact: refs[0], sourceAttempts: [refs[1]], rawIssues: [{ code: 'FAILED' }] }
    const receiptValue = { schema: 'cdt-evidence-receipt/v2', evidenceId: 'automated', manifestDigest: current.digest, evidence: { evidenceId: 'automated', acceptedLimitation: limitation } }
    const receiptBytes = bytes(JSON.stringify(receiptValue)); const receipt = { path: 'receipts/accepted.json', sha256: sha(receiptBytes) }
    const delta = value.deltas[0]; delta.changes = [change]
    delta.dispositions = [{ path: change.path, evidenceIds: ['automated'], reason: 'accepted limitation rerun' }]
    delta.reused = delta.reused.filter(row => row.evidenceId !== 'automated')
    delta.reruns = [{ evidenceId: 'automated', receipt, manifestDigest: current.digest, acceptanceRefs: refs }]
    delta.currentManifests = value.currentManifests; value.authoritativeTransitions[0].changes = delta.changes
    value.artifactsByHash.set(receipt.sha256, receiptBytes)
    refs.forEach((ref, index) => value.artifactsByHash.set(ref.sha256, bytes(index ? 'attempt' : 'decision')))
    attachReview(value, delta)
    const result = validateEvidenceLineage(value)
    expect(result).toMatchObject({ valid: true, affectedIds: ['automated'], issues: [] })
    expect(result.effectiveEvidence[0].acceptanceRefs).toEqual(refs)
    const byPath = new Map([[receipt.path, receiptBytes]])
    const packet = composeReceipts(result.effectiveEvidence, byPath, () => null, '7')
    const accepted = { decisionId: 'A7.2', stageId: '7', evidenceId: 'automated', technicalStatus: 'failed' }
    const validateLimitations = ({ rows }) => rows[0].acceptanceRefs.length === 2 ? { valid: true, acceptedLimitations: [accepted], issues: [] } : { valid: false, acceptedLimitations: [], issues: [{ code: 'MISSING_REFS' }] }
    expect(validateReceipts({ stage: { id: '7', automated: [{ id: 'automated' }], visual: [] }, receipts: packet, readArtifact: () => null, validateLimitations })).toEqual({ valid: true, acceptedLimitations: [accepted], issues: [] })
    const lineage = { baseline: value.baseline, deltas: [delta], manifestDeclarations: [{ evidenceId: 'automated', command: { argv: ['node'], cwd: '.' } }] }
    const baselineBody = JSON.parse(value.artifactsByHash.get(value.baseline.artifact.sha256).toString('utf8'))
    const allRefs = [value.baseline.artifact, ...value.baseline.acceptanceRefs, ...baselineBody.evidence.flatMap(row => [row.receipt, ...row.acceptanceRefs]),
      delta.reviewer.report, ...delta.reruns.flatMap(row => [row.receipt, ...row.acceptanceRefs]), ...delta.reused.flatMap(row => [row.receipt, ...row.acceptanceRefs])]
    const pathBytes = new Map(allRefs.map(item => [item.path, value.artifactsByHash.get(item.sha256)]))
    const closure = validateLineageClosure({ evidenceLineage: lineage,
      runtime: { authoritativeTransitions: value.authoritativeTransitions, currentManifests: value.currentManifests, issues: [] },
      readArtifact: path => pathBytes.get(path), stage: { id: '7', automated: [{ id: 'automated', argv: ['node'], cwd: '.' }] } })
    expect(closure).toMatchObject({ valid: true, issues: [] })
    expect(closure.receipts.testRuns[0].acceptanceRefs).toEqual(refs)
    expect(readLineageArtifacts(lineage, path => pathBytes.get(path)).byPath.has(refs[0].path)).toBe(true)
    const copy = () => { const next = structuredClone({ ...value, artifactsByHash: undefined })
      next.artifactsByHash = new Map(value.artifactsByHash); return next }
    const missing = copy(); missing.deltas[0].acceptanceRefs = undefined; missing.deltas[0].reruns[0].acceptanceRefs = []
    attachReview(missing, missing.deltas[0]); expect(validateEvidenceLineage(missing).valid).toBe(false)
    const extra = copy(); extra.deltas[0].reruns[0].acceptanceRefs.push({ path: '../unsafe', sha256: sha('unsafe') })
    attachReview(extra, extra.deltas[0]); expect(validateEvidenceLineage(extra).valid).toBe(false)
    const tampered = copy(); tampered.artifactsByHash.set(refs[0].sha256, bytes('tampered'))
    expect(validateEvidenceLineage(tampered).valid).toBe(false)
    const arbitrary = copy(); const ordinary = structuredClone(receiptValue); delete ordinary.evidence.acceptedLimitation
    const ordinaryBytes = bytes(JSON.stringify(ordinary)); const ordinaryRef = { path: receipt.path, sha256: sha(ordinaryBytes) }
    arbitrary.deltas[0].reruns[0].receipt = ordinaryRef; arbitrary.artifactsByHash.set(ordinaryRef.sha256, ordinaryBytes)
    attachReview(arbitrary, arbitrary.deltas[0]); expect(validateEvidenceLineage(arbitrary).valid).toBe(false)
  })

  test('rejects a hash-valid report whose actual decision and reviewer do not match the delta', () => {
    const value = evidenceLineageFixture(); attachReview(value, value.deltas[0], { identity: 'other-reviewer', decision: 'rejected' })
    expect(validateEvidenceLineage(value).valid).toBe(false)
  })

  test('reruns an environment-only manifest change without inventing a file change', () => {
    const value = evidenceLineageFixture(); const previous = value.currentManifests[0]
    const environment = { ...env, runtimeDigest: sha('new runtime') }
    const current = resolveEvidenceInputs({ evidenceId: previous.evidenceId, declaredInputs: previous.inputs,
      authoritativeSnapshot: { inputs: previous.inputs }, environment }).manifest
    value.currentManifests[0] = current; const delta = value.deltas[0]; delta.changes = []; delta.dispositions = []
    delta.currentManifests = value.currentManifests; delta.reused = delta.reused.filter(row => row.evidenceId !== current.evidenceId)
    const receiptBytes = bytes(JSON.stringify({ schema: 'cdt-evidence-receipt/v2', evidenceId: current.evidenceId, manifestDigest: current.digest }))
    const receipt = { path: 'receipts/environment-rerun.json', sha256: sha(receiptBytes) }; value.artifactsByHash.set(receipt.sha256, receiptBytes)
    delta.reruns = [{ evidenceId: current.evidenceId, receipt, manifestDigest: current.digest }]
    value.authoritativeTransitions[0].changes = []; attachReview(value, delta)
    expect(validateEvidenceLineage(value)).toMatchObject({ valid: true, affectedIds: ['automated'], issues: [] })
  })

  test('binds reused acceptance to the same evidence claim', () => {
    const value = evidenceLineageFixture(); value.deltas[0].reused.find(row => row.evidenceId === 'automated').acceptanceRefs = value.baseline.acceptanceRefs
    attachReview(value, value.deltas[0]); expect(validateEvidenceLineage(value).valid).toBe(false)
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
    const value = evidenceLineageFixture(); mutate(value)
    value.deltas[0].digest = canonicalValueDigest(Object.fromEntries(Object.entries(value.deltas[0])
      .filter(([key]) => key !== 'digest')))
    expect(validateEvidenceLineage(value).valid).toBe(false)
  })
})
