import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { canonicalValueDigest } from '../../../scripts/lib/contract/dispatch.mjs'
import { evaluateClosure, validateLineageClosure } from '../../../scripts/lib/evidence/gateClosure.mjs'
import { deriveCurrentManifests, readEvidenceLineageState } from '../../../scripts/lib/evidence/runtime.mjs'
import { validateReceipts } from '../../../scripts/lib/evidence/receipts.mjs'

const sha = value => createHash('sha256').update(value).digest('hex')
const oid = value => value.repeat(40)
const artifact = (path, value) => ({ path, sha256: sha(value) })

export function inventory(path, head) {
  const body = { schema: 'cdt-git-inventory/v1', head, tracked: [], untracked: [] }
  const value = { ...body, digest: sha(JSON.stringify(body)) }; const bytes = Buffer.from(JSON.stringify(value))
  return { value, bytes, ref: { path, sha256: sha(bytes) } }
}

export async function registryEvaluation({ from, to, inventoryArtifacts, values, reader, endpointLocal = false }) {
  const baselineBytes = Buffer.from('{}'); const baselineRef = artifact('baseline.json', baselineBytes)
  const evidenceLineage = { schema: 'cdt-evidence-lineage/v2', baseline: { artifact: baselineRef,
    inventoryDigest: from.value.digest, ...(endpointLocal ? { inventoryArtifact: from.ref } : {}) },
    inventoryArtifacts, deltas: [{ from: { commit: from.value.head, tree: oid('c'), inventoryDigest: from.value.digest,
      ...(endpointLocal ? { inventoryArtifact: from.ref } : {}) },
      to: { commit: to.value.head, tree: oid('d'), inventoryDigest: to.value.digest,
        ...(endpointLocal ? { inventoryArtifact: to.ref } : {}) } }], manifestDeclarations: [] }
  const artifacts = new Map([[baselineRef.path, baselineBytes], ...values]); const reads = new Map(); let lineageInput
  const readArtifact = reader ?? (path => { reads.set(path, (reads.get(path) ?? 0) + 1); return artifacts.get(path) })
  const valid = { valid: true, issues: [] }
  const outcomes = await evaluateClosure({ contract: { repo: {}, requirements: [], modelPolicy: {} },
    stage: { id: '1', branch: 'codex/cdt-recovery-s1', automated: [], visual: [], metadataOnlyChanges: [] },
    receipts: { evidenceLineage, dispatchBindings: {}, baselineInventory: from.value, approval: {} }, sourceOutcome: valid,
    readArtifact, readRepositoryBytes: () => Buffer.alloc(0), repositoryRoot: '.', collectCurrentInventory: async () => to.value,
    readRepositoryState: async () => ({ actual: {} }), readModelState: async () => ({}), readText: async () => '',
    readEvidenceLineageState: async input => { lineageInput = input; return { authoritativeTransitions: [], currentManifests: [], issues: [] } },
    validators: { validateContract: () => valid, assessReadiness: () => valid, verifyRepositoryBindings: () => ({ ...valid, binding: {} }),
      validateOwnershipEvidence: () => ({ ...valid, ownership: {} }), validateDispatchBindings: () => valid,
      validatePacketArtifact: () => ({ ...valid, packetDigest: sha('packet') }), validateReceipts: () => valid,
      validateModelPolicy: () => valid, validateTopology: () => valid, validateApproval: () => valid,
      adaptBrowserCapture: () => valid, validateEvidenceLineage: input => ({ ...valid, input, affectedIds: [], effectiveEvidence: [] }) } })
  return { outcomes, reads, lineageInput }
}

export async function evaluateDeclaredMetadataOnlyRegistry({ repositoryRoot }) {
  const metadataPath = 'docs/handoffs/2026-09-13-customer-defect-trends-stage1-preparation.md'
  const metadataBytes = Buffer.from('deterministic metadata-only handoff fixture\n')
  mkdirSync(join(repositoryRoot, 'docs/handoffs'), { recursive: true }); writeFileSync(join(repositoryRoot, metadataPath), metadataBytes)
  const stage = { id: '1', branch: 'codex/cdt-recovery-s1', automated: [{ id: 'A1.1', argv: ['node', 'test.mjs'],
    cwd: '.', expectedTests: ['passes'] }], visual: [], metadataOnlyChanges: [metadataPath] }
  const groups = ['config', 'runtime', 'toolchain', 'fixtures', 'schema', 'claim']; const virtualPath = 'stage:A1.1'
  const declaration = { evidenceId: 'A1.1', inputs: [{ path: virtualPath, source: 'stage-requirement', kind: 'virtual' }],
    command: { argv: ['node', 'test.mjs'], cwd: '.' }, environmentInputs: Object.fromEntries(groups.map(group => [group, [virtualPath]])) }
  const derived = await deriveCurrentManifests({ repositoryRoot, declarations: [declaration], stage })
  const manifest = derived.currentManifests[0]
  const report = { schema: 'cdt-test-report/v1', discoveredTestIds: ['passes'], executedTestIds: ['passes'],
    passedTestIds: ['passes'], skippedTestIds: [], counts: { discovered: 1, executed: 1, passed: 1, skipped: 0 }, exitCode: 0 }
  const reportBytes = Buffer.from(JSON.stringify(report)); const reportRef = artifact('reports/a1.json', reportBytes)
  const evidence = { evidenceId: 'A1.1', requirementIds: ['R15'], reportArtifact: reportRef, bindings: {} }
  const receiptBytes = Buffer.from(JSON.stringify({ schema: 'cdt-evidence-receipt/v2', evidenceId: 'A1.1',
    manifestDigest: manifest.digest, evidence })); const receiptRef = artifact('receipts/a1.json', receiptBytes)
  const commitA = oid('a'); const commitB = oid('b'); const commitC = oid('c'); const docBlob = oid('d')
  const node = blob => ({ blob, mode: '100644' }); const docRow = { path: 'docs/note.md', index: node(docBlob), worktree: node(docBlob) }
  const metadataRow = { path: metadataPath, index: node(oid('e')), worktree: node(oid('e')) }
  const makeInventory = (path, head, tracked) => { const body = { schema: 'cdt-git-inventory/v1', head, tracked, untracked: [] }
    const value = { ...body, digest: sha(JSON.stringify(body)) }; const bytes = Buffer.from(JSON.stringify(value)); return { value, bytes, ref: artifact(path, bytes) } }
  const baselineInventory = makeInventory('inventory/a.json', commitA, [])
  const intermediateInventory = makeInventory('inventory/b.json', commitB, [docRow])
  const currentInventory = makeInventory('inventory/c.json', commitC, [docRow, metadataRow])
  const candidate = { commit: commitA, tree: oid('1') }
  const baselineBody = { schema: 'cdt-evidence-baseline/v2', candidate, inventoryDigest: baselineInventory.value.digest,
    manifests: [manifest], acceptanceRefs: [], evidence: [{ evidenceId: 'A1.1', manifestDigest: manifest.digest,
      receipt: receiptRef, acceptanceRefs: [] }], coverage: [{ path: 'docs/note.md', evidenceIds: [] }] }
  const baselineBytes = Buffer.from(JSON.stringify(baselineBody)); const baselineRef = artifact('baseline.json', baselineBytes)
  const values = new Map([[baselineRef.path, baselineBytes], [receiptRef.path, receiptBytes], [reportRef.path, reportBytes],
    [baselineInventory.ref.path, baselineInventory.bytes], [intermediateInventory.ref.path, intermediateInventory.bytes],
    [currentInventory.ref.path, currentInventory.bytes]])
  const reviewed = delta => { const core = { ...delta, reviewer: { ...delta.reviewer } }
    const reviewBody = { schema: 'cdt-evidence-delta-review/v2', identity: delta.reviewer.identity, independent: true,
      decision: 'accepted', reviewedDeltaDigest: canonicalValueDigest(core) }
    const bytes = Buffer.from(JSON.stringify(reviewBody)); const ref = artifact(`reviews/delta-${delta.sequence}.json`, bytes); values.set(ref.path, bytes)
    const withReview = { ...delta, reviewer: { ...delta.reviewer, report: ref } }; return { ...withReview, digest: canonicalValueDigest(withReview) } }
  const reused = [{ evidenceId: 'A1.1', receipt: receiptRef, manifestDigest: manifest.digest, acceptanceRefs: [] }]
  const endpoint = (commit, tree, value) => ({ commit, tree, inventoryDigest: value.digest })
  const change1 = { path: 'docs/note.md', oldPath: null, oldSha256: null, newSha256: sha('note'), oldMode: null, newMode: '100644' }
  const delta1 = reviewed({ sequence: 1, previousDigest: baselineRef.sha256,
    from: endpoint(commitA, oid('1'), baselineInventory.value), to: endpoint(commitB, oid('2'), intermediateInventory.value),
    changes: [change1], dispositions: [{ path: change1.path, evidenceIds: [], reason: 'covered documentation' }],
    reruns: [], currentManifests: [manifest], reused, reviewer: { identity: 'reviewer-1', independent: true, decision: 'accepted' } })
  const change2 = { path: metadataPath, oldPath: null, oldSha256: null, newSha256: sha(metadataBytes), oldMode: null, newMode: '100644' }
  const delta2 = reviewed({ sequence: 2, previousDigest: delta1.digest,
    from: endpoint(commitB, oid('2'), intermediateInventory.value), to: endpoint(commitC, oid('3'), currentInventory.value),
    changes: [change2], dispositions: [{ path: metadataPath, evidenceIds: [], classification: 'metadata-only', reason: 'handoff metadata' }],
    reruns: [], currentManifests: [manifest], reused, reviewer: { identity: 'reviewer-2', independent: true, decision: 'accepted' } })
  const evidenceLineage = { schema: 'cdt-evidence-lineage/v2', baseline: { artifact: baselineRef, candidate,
    inventoryDigest: baselineInventory.value.digest, inventoryArtifact: baselineInventory.ref, manifests: [manifest], acceptanceRefs: [] },
    inventoryArtifacts: [intermediateInventory.ref, currentInventory.ref], deltas: [delta1, delta2], manifestDeclarations: [declaration] }
  const trees = new Map([[commitA, oid('1')], [commitB, oid('2')], [commitC, oid('3')]])
  const runner = async args => { if (args.includes('rev-parse')) { const ref = args.at(-1); const commit = ref.slice(0, 40)
    return { stdout: `${ref.endsWith('^{tree}') ? trees.get(commit) : commit}\n` } } return { stdout: Buffer.from('note') } }
  const reads = new Map(); const readArtifact = path => { reads.set(path, (reads.get(path) ?? 0) + 1); return values.get(path) }
  const valid = { valid: true, issues: [] }; const outcomes = await evaluateClosure({ contract: { repo: {}, requirements: [], modelPolicy: {} },
    stage, receipts: { evidenceLineage, dispatchBindings: {}, baselineInventory: baselineInventory.value, approval: {} }, sourceOutcome: valid,
    readArtifact, readRepositoryBytes: () => Buffer.alloc(0), repositoryRoot, collectCurrentInventory: async () => currentInventory.value,
    readRepositoryState: async () => ({ actual: {} }), readModelState: async () => ({}), readText: async () => '',
    readEvidenceLineageState: input => readEvidenceLineageState({ ...input, runner }),
    validators: { validateContract: () => valid, assessReadiness: () => valid, verifyRepositoryBindings: () => ({ ...valid, binding: {} }),
      validateOwnershipEvidence: () => ({ ...valid, ownership: {} }), validateDispatchBindings: () => valid,
      validatePacketArtifact: () => ({ ...valid, packetDigest: sha('packet') }), validateReceipts,
      validateModelPolicy: () => valid, validateTopology: () => valid, validateApproval: () => valid, adaptBrowserCapture: () => valid } })
  const closureReads = new Map(reads)
  const inventoriesByDigest = new Map([baselineInventory, intermediateInventory, currentInventory]
    .map(row => [row.value.digest, row.value]))
  const runtime = await readEvidenceLineageState({ repositoryRoot, evidenceLineage,
    baselineInventory: baselineInventory.value, currentInventory: currentInventory.value, inventoriesByDigest, stage,
    readEvidenceArtifact: readArtifact, runner })
  const undeclared = validateLineageClosure({ evidenceLineage, runtime, readArtifact,
    stage: { ...stage, metadataOnlyChanges: [] } })
  return {
    metadataDigest: sha(metadataBytes), derivedIssues: derived.issues, outcomes, reads: closureReads, intermediateInventory, currentInventory, undeclared,
  }
}

export { sha, oid, artifact }
