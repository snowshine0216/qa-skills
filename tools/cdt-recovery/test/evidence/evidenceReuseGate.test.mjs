import { createHash } from 'node:crypto'
import { describe, expect, test } from 'vitest'
import { createClosureEvidenceDigest } from '../../scripts/lib/evidence/closureEvidence.mjs'
import { validateTerminalMetadata } from '../../scripts/lib/evidence/terminalMetadata.mjs'
import { evaluateClosure, validateLineageClosure } from '../../scripts/lib/evidence/gateClosure.mjs'
import { resolveEvidenceInputs } from '../../scripts/lib/evidence/inputManifest.mjs'
import { validateReceipts } from '../../scripts/lib/evidence/receipts.mjs'

const sha = value => createHash('sha256').update(value).digest('hex')
const oid = value => value.repeat(40)
const artifact = (path, value) => ({ path, sha256: sha(value) })

describe('v2 evidence reuse gate', () => {
  test('composes real v2 lineage while retaining independent hard-gate failures', async () => {
    const env = Object.fromEntries(['command', 'config', 'runtime', 'toolchain', 'fixtures', 'schema', 'claim']
      .map(name => [`${name}Digest`, sha(name)]))
    const inputs = [{ path: 'src/a.mjs', sha256: sha('source'), mode: '100644', kind: 'file' }]
    const manifest = resolveEvidenceInputs({ evidenceId: 'A0.1', declaredInputs: inputs,
      authoritativeSnapshot: { inputs }, environment: env }).manifest
    const report = { schema: 'cdt-test-report/v1', discoveredTestIds: ['passes'], executedTestIds: ['passes'],
      passedTestIds: ['passes'], skippedTestIds: [], counts: { discovered: 1, executed: 1, passed: 1, skipped: 0 }, exitCode: 0 }
    const reportBytes = Buffer.from(JSON.stringify(report)); const reportRef = { path: 'reports/a.json', sha256: sha(reportBytes) }
    const evidence = { evidenceId: 'A0.1', requirementIds: ['R15'], reportArtifact: reportRef, bindings: { historical: true } }
    const wrapperBytes = Buffer.from(JSON.stringify({ schema: 'cdt-evidence-receipt/v2', evidenceId: 'A0.1',
      manifestDigest: manifest.digest, evidence })); const wrapper = { path: 'receipts/a.json', sha256: sha(wrapperBytes) }
    const candidate = { commit: oid('a'), tree: oid('b') }
    const inventoryBody = { schema: 'cdt-git-inventory/v1', head: candidate.commit, tracked: [], untracked: [] }
    const baselineInventory = { ...inventoryBody, digest: sha(JSON.stringify(inventoryBody)) }
    const inventoryBytes = Buffer.from(JSON.stringify(baselineInventory)); const inventoryDigest = baselineInventory.digest
    const baselineBody = { schema: 'cdt-evidence-baseline/v2', candidate, inventoryDigest, manifests: [manifest],
      acceptanceRefs: [], evidence: [{ evidenceId: 'A0.1', manifestDigest: manifest.digest, receipt: wrapper,
        acceptanceRefs: [] }], coverage: [] }
    const baselineBytes = Buffer.from(JSON.stringify(baselineBody)); const baselineRef = { path: 'baseline.json', sha256: sha(baselineBytes) }
    const inventoryRef = artifact('inventory.json', inventoryBytes)
    const evidenceLineage = { schema: 'cdt-evidence-lineage/v2', baseline: { artifact: baselineRef, candidate,
      inventoryDigest, inventoryArtifact: inventoryRef, manifests: [manifest], acceptanceRefs: [] }, deltas: [],
      manifestDeclarations: [{ evidenceId: 'A0.1', command: { argv: ['node', 'test.mjs'], cwd: '.' } }] }
    const values = new Map([[baselineRef.path, baselineBytes], [wrapper.path, wrapperBytes], [reportRef.path, reportBytes],
      [inventoryRef.path, inventoryBytes]])
    const valid = { valid: true, issues: [] }; const hardFailure = { valid: false, issues: [{ code: 'WRONG_INTEGRATION_TARGET' }] }
    const stage = { id: '0', branch: 'codex/s0', automated: [{ id: 'A0.1', argv: ['node', 'test.mjs'], cwd: '.',
      expectedTests: ['passes'] }], visual: [], ownedChanges: [] }
    const receipts = { evidenceLineage, dispatchBindings: {}, baselineInventory, approval: {} }
    const outcomes = await evaluateClosure({ contract: { repo: { integration: 'codex/integration' }, requirements: [] }, stage,
      receipts, sourceOutcome: valid, readArtifact: path => values.get(path), readRepositoryBytes: () => Buffer.alloc(0),
      repositoryRoot: '.', collectCurrentInventory: async () => baselineInventory,
      readRepositoryState: async () => ({ actual: {} }), readModelState: async () => ({}), readText: async () => '',
      readEvidenceLineageState: async () => ({ authoritativeTransitions: [], currentManifests: [manifest], issues: [] }),
      validators: { validateContract: () => valid, assessReadiness: () => valid, verifyRepositoryBindings: () => ({ ...valid, binding: {} }),
        validateDispatchBindings: () => valid, validatePacketArtifact: () => ({ ...valid, packetDigest: sha('packet') }),
        validateOwnershipEvidence: () => ({ ...valid, ownership: { digest: sha('owner') } }), adaptBrowserCapture: () => valid,
        validateReceipts, validateModelPolicy: () => valid, validateTopology: () => hardFailure,
        validateApproval: ({ evidenceValid }) => evidenceValid ? valid : { valid: false, issues: [{ code: 'INVALID_EVIDENCE' }] } } })
    expect(outcomes.flatMap(row => row.issues).map(row => row.code)).toEqual(['WRONG_INTEGRATION_TARGET'])
  })

  test('loads immutable artifacts while taking transitions and current manifests only from runtime state', () => {
    const baseline = artifact('baseline.json', 'baseline')
    const receipt = artifact('receipts/a.json', JSON.stringify({ evidenceId: 'A0.1' }))
    const evidenceLineage = { schema: 'cdt-evidence-lineage/v2', baseline: { artifact: baseline }, deltas: [],
      authoritativeTransitions: ['forged'], currentManifests: ['forged'] }
    const runtime = { authoritativeTransitions: [{ actual: 'transition' }], currentManifests: [{ actual: 'manifest' }], issues: [] }
    const validateEvidenceLineage = input => ({ valid: true, affectedIds: [], issues: [],
      effectiveEvidence: [{ evidenceId: 'A0.1', receipt, manifestDigest: sha('inputs'), acceptanceRefs: [] }], input })
    const values = new Map([[baseline.path, Buffer.from('baseline')], [receipt.path, Buffer.from(JSON.stringify({ evidenceId: 'A0.1' }))]])
    const result = validateLineageClosure({ evidenceLineage, runtime,
      stage: { id: '0', automated: [], metadataOnlyChanges: ['docs/handoff.md'] },
      readArtifact: path => values.get(path), validateEvidenceLineage })
    expect(result.lineage.input.authoritativeTransitions).toBe(runtime.authoritativeTransitions)
    expect(result.lineage.input.currentManifests).toBe(runtime.currentManifests)
    expect(result.receipts.testRuns).toEqual([{ evidenceId: 'A0.1' }])
    expect(result.lineage.input.metadataOnlyChanges).toEqual(['docs/handoff.md'])
  })

  test('binds composed closure to verified evidence inputs without rebinding provenance to current Git', () => {
    const stage = { id: '0', automated: [{ id: 'A0.1' }], visual: [{ id: 'E0.1' }] }
    const lineage = { schema: 'cdt-evidence-lineage-result/v2', valid: true, affectedIds: [], issues: [],
      effectiveEvidence: [
        { evidenceId: 'A0.1', receipt: artifact('receipts/a.json', 'a'), manifestDigest: sha('agent inputs'), acceptanceRefs: [] },
        { evidenceId: 'E0.1', receipt: artifact('receipts/e.json', 'e'), manifestDigest: sha('ui inputs'),
          acceptanceRefs: [artifact('accepted/e.png', 'image')] },
      ] }
    const first = createClosureEvidenceDigest({ stage, receipts: {}, identities: { dispatchPacketDigest: sha('packet') }, lineage })
    const later = createClosureEvidenceDigest({ stage, receipts: {}, identities: {
      dispatchPacketDigest: sha('packet'), candidateCommit: oid('f'), currentInventoryDigest: sha('later inventory'),
    }, lineage })
    expect(first).toMatchObject({ valid: true, packet: { schema: 'cdt-closure-evidence/v2', stageId: '0' }, issues: [] })
    expect(later.digest).toBe(first.digest)
    expect(later.packet.effectiveEvidence[1].acceptanceRefs).toEqual(lineage.effectiveEvidence[1].acceptanceRefs)
  })

  test('verifies terminal metadata after merge without feeding terminal identity into execution evidence', () => {
    const handoff = artifact('docs/handoff.md', 'handoff')
    const transition = artifact('evidence/transition.json', 'transition')
    const input = { frozenExecution: { packetDigest: sha('packet'), metadataPaths: [handoff.path, transition.path] },
      metadataDelta: { executionPacketDigest: sha('packet'), acceptedHead: oid('a'), mergeCommit: oid('b'),
        metadata: [handoff, transition] }, authoritativeGit: { acceptedHead: oid('a'), mergeCommit: oid('b'), reachable: true,
        changedPaths: [handoff.path, transition.path] }, artifactBytes: new Map([[handoff.sha256, Buffer.from('handoff')],
        [transition.sha256, Buffer.from('transition')]]) }
    const result = validateTerminalMetadata(input)
    expect(result).toMatchObject({ valid: true, receipt: { schema: 'cdt-terminal-metadata/v1',
      executionPacketDigest: sha('packet'), reachable: true }, issues: [] })
    const tampered = structuredClone({ ...input, artifactBytes: undefined }); tampered.artifactBytes = input.artifactBytes
    tampered.authoritativeGit.changedPaths.push('src/gate.mjs')
    expect(validateTerminalMetadata(tampered).issues.map(row => row.code)).toContain('TERMINAL_METADATA_DELTA_MISMATCH')
  })
})
