import { createHash } from 'node:crypto'
import { describe, expect, test } from 'vitest'
import { runCheck, runGateHook } from '../../scripts/check.mjs'
import { validateLineageClosure } from '../../scripts/lib/evidence/gateClosure.mjs'
import { validateReceipts } from '../../scripts/lib/evidence/receipts.mjs'
import { bytes, input, manifest, oid, sha } from './fixtures/lineage.mjs'
import { limitationFixture } from './fixtures/limitations.mjs'

const digest = value => createHash('sha256').update(value).digest('hex')
const refsOf = policy => [policy.decisionArtifact, ...policy.sourceAttempts,
  ...(policy.requiredTestsProof ? [policy.requiredTestsProof.receipt, policy.requiredTestsProof.report] : [])]
  .map(({ path, sha256 }) => ({ path, sha256 }))
const acceptedIds = result => result.output.acceptedLimitations.map(row => row.evidenceId)

const v2Fixture = (value, dropRef = false) => {
  const manifests = value.rows.map((row, index) => manifest(row.evidenceId, [input(`src/${index}.mjs`, `${index}`)]))
  const wrappers = value.rows.map((row, index) => {
    const evidence = { ...row, ...(row.evidenceId === 'E7.1' ? { mode: 'live' } : {}) }
    const body = { schema: 'cdt-evidence-receipt/v2', evidenceId: row.evidenceId,
      manifestDigest: manifests[index].digest, evidence }
    const data = bytes(JSON.stringify(body)); const ref = { path: `receipts/${row.evidenceId}.json`, sha256: sha(data) }
    value.artifacts.set(ref.path, data); return { body, ref }
  })
  const candidate = { commit: oid('a'), tree: oid('b') }
  const evidence = wrappers.map((wrapper, index) => ({ evidenceId: value.rows[index].evidenceId,
    manifestDigest: manifests[index].digest, receipt: wrapper.ref,
    acceptanceRefs: dropRef && index === 0 ? refsOf(value.policies[index]).slice(1) : refsOf(value.policies[index]) }))
  const baselineBody = { schema: 'cdt-evidence-baseline/v2', candidate, inventoryDigest: sha('inventory'),
    manifests, acceptanceRefs: [], evidence, coverage: [] }
  const baselineBytes = bytes(JSON.stringify(baselineBody)); const baselineRef = { path: 'baseline.json', sha256: sha(baselineBytes) }
  value.artifacts.set(baselineRef.path, baselineBytes)
  const evidenceLineage = { schema: 'cdt-evidence-lineage/v2', baseline: { artifact: baselineRef, candidate,
    inventoryDigest: baselineBody.inventoryDigest, manifests, acceptanceRefs: [] }, deltas: [],
    manifestDeclarations: value.stage.automated.map(row => ({ evidenceId: row.id, command: { argv: row.argv, cwd: row.cwd } })) }
  return { evidenceLineage, manifests }
}

const gateFixture = value => {
  const stage = { ...value.stage, milestone: 'Stage 7', branch: 'codex/cdt-recovery-s7', dependencies: ['6'],
    workItems: ['S7.3-R1'], ownedChanges: [{ path: 'tools/cdt-recovery/', disposition: 'existing' }],
    mandatorySourceAttempts: [], decisionRefs: [], rollback: 'revert' }
  const contract = { schema: 'cdt-stage-contract/v1', workstreamId: 'customer-defect-trends-recovery', revision: 19,
    approvedPlan: { sha256: 'a'.repeat(64) }, requirementBaseline: { sourcePath: 'requirements.md' },
    repo: { integration: 'codex/cdt-recovery', finalBase: 'main' }, modelPolicy: { role: 'implementer',
      model: 'gpt-5.6-sol', reasoningEffort: 'high', fallback: 'forbidden-without-user-change' }, stages: { 7: stage } }
  const receipts = { schema: 'cdt-stage-receipt/v1', stageId: '7', packetDigest: 'b'.repeat(64),
    acceptedLimitations: [{ evidenceId: 'A7.4' }], testRuns: value.rows.slice(0, 2),
    visualArtifacts: value.rows.slice(2), dispatchBindings: {}, approval: {}, sourceInventory: {} }
  const contractBytes = bytes(JSON.stringify(contract)); const receiptBytes = bytes(JSON.stringify(receipts))
  const run = options => runCheck({ ...options, readJson: async path => path === 'contract.json' ? contract : receipts,
    readText: async () => 'requirements', readArtifact: path => value.artifacts.get(path),
    readRepositoryBytes: path => value.sources.get(path) ?? bytes('repository'),
    collectCurrentInventory: async () => ({}), readRepositoryState: async () => ({ actual: {} }),
    readModelState: async () => ({ configured: contract.modelPolicy, loaded: contract.modelPolicy, resolved: null }), write: () => {} })
  return { stage, contract, receipts, contractBytes, receiptBytes, run }
}

describe('Stage7 limitation integration', () => {
  test('Stage7 closure accepts only exact A7.2 and served-open limitations without relabelling technical state', async () => {
    const value = limitationFixture(); const gate = gateFixture(value)
    const result = await runGateHook({ argv: ['--stage', '7', '--contract', 'contract.json', '--receipt', 'receipt.json'],
      run: gate.run, readBytes: async path => path === 'contract.json' ? gate.contractBytes : gate.receiptBytes, write: () => {} })
    expect(result.output.status).toBe('blocked')
    expect(acceptedIds(result)).toEqual(['A7.2', 'A7.3', 'E7.1'])
    expect(result.output.acceptedLimitations.map(row => row.technicalStatus)).toEqual(['failed', 'unavailable', 'live-unavailable'])
    expect(result.output.issues.map(row => row.code)).toContain('MISSING_STAGE7_LEDGER')
    expect(acceptedIds(result)).not.toContain('A7.4')

    const v2 = v2Fixture(value)
    const closure = validateLineageClosure({ evidenceLineage: v2.evidenceLineage,
      runtime: { authoritativeTransitions: [], currentManifests: v2.manifests, issues: [] },
      readArtifact: path => value.artifacts.get(path), stage: gate.stage })
    expect(closure).toMatchObject({ valid: true, issues: [] })
    expect(validateReceipts({ stage: gate.stage, receipts: closure.receipts,
      readArtifact: path => value.artifacts.get(path), readRepositoryBytes: path => value.sources.get(path) }))
      .toMatchObject({ valid: true, acceptedLimitations: [
        expect.objectContaining({ evidenceId: 'A7.2' }), expect.objectContaining({ evidenceId: 'A7.3' }),
        expect.objectContaining({ evidenceId: 'E7.1' }),
      ] })
    const missing = limitationFixture(); const missingV2 = v2Fixture(missing, true)
    expect(validateLineageClosure({ evidenceLineage: missingV2.evidenceLineage,
      runtime: { authoritativeTransitions: [], currentManifests: missingV2.manifests, issues: [] },
      readArtifact: path => missing.artifacts.get(path), stage: gate.stage }).valid).toBe(false)
    const a74 = limitationFixture(); a74.rows[1].acceptedLimitation.evidenceId = 'A7.4'
    expect(validateReceipts({ stage: a74.stage, receipts: { schema: 'cdt-stage-receipt/v1', stageId: '7',
      testRuns: a74.rows.slice(0, 2), visualArtifacts: a74.rows.slice(2) }, readArtifact: path => a74.artifacts.get(path),
      readRepositoryBytes: path => a74.sources.get(path) }).acceptedLimitations.map(row => row.evidenceId)).not.toContain('A7.4')
  })
})
