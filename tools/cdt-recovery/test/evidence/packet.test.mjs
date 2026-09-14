import { createHash } from 'node:crypto'
import { describe, expect, test } from 'vitest'

const loadPacket = () => import('../../scripts/lib/evidence/packet.mjs')
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const stable = value => Array.isArray(value) ? value.map(stable) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value
const baseBinding = () => ({
  stageId: '0', milestone: 'Reviewed milestone',
  planDigestSet: [{ path: 'plan.md', sha256: digest('plan'), disposition: 'existing' }],
  referenceDigest: digest('reference'),
  allowedChanges: [{ path: 'owned.txt', index: { oldBlob: null, newBlob: 'a' }, worktree: { oldBlob: null, newBlob: 'a' } }],
  baselineInventoryDigest: digest('baseline'), reviewedDispositions: [{ path: 'owned.txt', disposition: 'owned' }],
  currentInventoryDigest: digest('current'), ownershipDigest: digest('ownership'),
  personalInstallationDigest: digest('personal-installation'),
  modelPolicy: { role: 'implementer', model: 'gpt-5.6-sol', reasoningEffort: 'high' },
  topology: { stageBranch: 'codex/cdt-recovery-s0', integration: 'codex/cdt-recovery', acceptedHeadSha: 'head' },
})
const workItem = () => ({ id: 'S0.4', stage: '0', requirementIds: ['R15'], currentOwner: {}, currentBehaviorEvidence: [{}], expectedBehavior: 'complete',
  redTest: { name: 'red' }, greenChange: { files: ['owned.txt'] }, contract: {}, verification: { evidence: ['evidence/result.json'] },
  rollback: 'revert', dependencies: [], openDecisions: [] })
const planDigest = () => digest(JSON.stringify(stable({ schemaVersion: 'implementation-plan/v1', pathIndex: [], workItems: [workItem()] })))
const review = (reviewType, reviewerId) => ({ reviewType, reviewerId, planSha256: planDigest(), workItemIds: ['S0.4'], findings: [{
  issueId: `${reviewType}-complete`, reviewType, workItemIds: ['S0.4'], decision: 'complete', evidence: ['review.json'], materiality: false,
  authority: 'reviewer', disposition: 'non-material', resolutionEvidence: [], readinessReviewItems: [],
}] })
const packetBase = () => ({ schema: 'cdt-stage-dispatch/v1', rootSessionId: 'root-A', sessionIdentityAssurance: 'host-provided',
  freshSessionUserRef: null, sessionObservabilityLimit: null,
  handoffPath: 'docs/handoff.md', transitionReceiptPath: 'evidence/transition.json', ...baseBinding(), ownedChanges: [{ path: 'owned.txt' }],
  personalRepository: { rootIdentity: '/Users/test/.agents', stageBranch: 'codex/cdt-stage-workflow-s0',
    integration: 'codex/cdt-stage-workflow', baseCommit: '1'.repeat(40), installedRoot: '/Users/test/.agents', ownedPaths: ['skills/implementation-plan/'] },
  approvedPlan: { path: 'plan.md', digestSet: baseBinding().planDigestSet }, workItemIds: ['S0.4'], workItems: [workItem()],
  implementationPlan: { schemaVersion: 'implementation-plan/v1', pathIndex: [], workItems: [workItem()] }, implementationPlanSha256: planDigest(),
  redTests: [{ workItemId: 'S0.4', ...workItem().redTest }], greenChanges: [{ workItemId: 'S0.4', ...workItem().greenChange }],
  requiredEvidence: [{ workItemId: 'S0.4', evidence: workItem().verification.evidence }], rollbacks: [{ workItemId: 'S0.4', rollback: 'revert' }],
  dependencies: [{ workItemId: 'S0.4', dependencies: [] }], ownedPaths: ['owned.txt'], protectedForeignPaths: ['foreign.txt'], nonGoals: ['No Stage 1.'],
  readinessResult: { ready: true, semanticReviewRequired: true, issues: [], reviewItems: [], planSha256: planDigest(), workItemIds: ['S0.4'] },
  planReviews: [review('cold-implementer', 'cold'), review('cross-stage', 'cross')],
  planApproval: { source: 'user-message', ref: 'user-message:approved', decision: 'approved', scope: 'implementation-plan', stageId: '0', planSha256: planDigest(), workItemIds: ['S0.4'] },
  contractSha256: digest('contract'), closureGateHook: { cwd: '.', contractPath: 'contract.json', receiptPath: 'receipt.json', evidenceRoot: 'evidence',
    argv: ['node', 'tools/cdt-recovery/scripts/check.mjs', '--stage', '0', '--contract', 'contract.json', '--receipt', 'receipt.json', '--evidence-root', 'evidence'],
    expected: { schema: 'cdt-stage-gate-result/v1', status: 'ready', stageId: '0', gate: 'stage-evidence', planSha256: digest('plan'), packetSha256: null, contractSha256: digest('contract'), issues: [] } } })
const packet = () => {
  const base = packetBase(); const core = structuredClone(base); delete core.closureGateHook.expected.packetSha256
  const packetDigest = digest(JSON.stringify(stable(core)))
  return { ...base, packetDigest, closureGateHook: { ...base.closureGateHook, expected: { ...base.closureGateHook.expected, packetSha256: packetDigest } } }
}
const binding = () => { const { packetDigest: _ignored, ...value } = packet(); return value }
const receipt = () => {
  const bytes = Buffer.from(JSON.stringify(packet()))
  return { ...binding(), packetDigest: packet().packetDigest, packetArtifact: { path: 'evidence/dispatch.json', sha256: digest(bytes) } }
}
const codes = result => result.issues.map(({ code }) => code)

describe('packet evidence', () => {
  test('hashes canonical JSON parsed from actual packet bytes', async () => {
    const { canonicalPacketDigest } = await loadPacket()
    expect(canonicalPacketDigest(Buffer.from('{"b":2,"a":1}'))).toMatchObject({
      valid: true, digest: '43258cff783fe7036d8a43033f830adfc60ec037382473548ac742b888292777', issues: [],
    })
  })

  test('excludes only declared self-digest fields from the canonical packet digest', async () => {
    const { canonicalPacketDigest } = await loadPacket(); const value = packet()
    const original = canonicalPacketDigest(Buffer.from(JSON.stringify(value))).digest
    value.packetDigest = 'f'.repeat(64); value.closureGateHook.expected.packetSha256 = 'e'.repeat(64)
    expect(canonicalPacketDigest(Buffer.from(JSON.stringify(value))).digest).toBe(original)
    value.closureGateHook.expected.status = 'blocked'
    expect(canonicalPacketDigest(Buffer.from(JSON.stringify(value))).digest).not.toBe(original)
  })

  test('binds a hashed packet artifact to computed stage and receipt identities', async () => {
    const { validatePacketArtifact } = await loadPacket()
    const value = receipt()
    expect(validatePacketArtifact({ receipt: value, expected: binding(), readArtifact: () => Buffer.from(JSON.stringify(packet())) })).toMatchObject({ valid: true, packetDigest: value.packetDigest, issues: [] })
  })

  test.each([
    ['malformed packet', () => Buffer.from('{'), 'INVALID_PACKET_BYTES'],
    ['changed packet bytes', () => Buffer.from(`${JSON.stringify(packet())}\n`), 'ARTIFACT_DIGEST_MISMATCH'],
    ['missing packet row', () => null, 'INVALID_PACKET_ARTIFACT'],
  ])('rejects %s', async (_label, bytes, code) => {
    const { validatePacketArtifact } = await loadPacket()
    const value = receipt()
    if (bytes() === null) value.packetArtifact = null
    if (code === 'INVALID_PACKET_BYTES') value.packetArtifact.sha256 = digest(bytes())
    expect(codes(validatePacketArtifact({ receipt: value, expected: binding(), readArtifact: () => bytes() }))).toContain(code)
  })

  test('rejects traversal and a self-consistent packet with the wrong milestone', async () => {
    const { validatePacketArtifact } = await loadPacket()
    const unsafe = receipt(); unsafe.packetArtifact.path = '../dispatch.json'
    const wrongPacket = { ...packet(), milestone: 'Different milestone' }
    const wrongBytes = Buffer.from(JSON.stringify(wrongPacket)); const wrong = receipt()
    wrong.packetArtifact.sha256 = digest(wrongBytes); wrong.packetDigest = digest(wrongBytes)
    expect(codes(validatePacketArtifact({ receipt: unsafe, expected: binding(), readArtifact: () => Buffer.from(JSON.stringify(packet())) }))).toContain('UNSAFE_ARTIFACT_PATH')
    expect(codes(validatePacketArtifact({ receipt: wrong, expected: binding(), readArtifact: () => wrongBytes }))).toContain('PACKET_BINDING_MISMATCH')
  })

  test('rejects self-consistent closure evidence that drifts from the reviewed current inventory', async () => {
    const { validatePacketArtifact } = await loadPacket(); const expected = binding(); const value = receipt()
    const changed = packet(); changed.currentInventoryDigest = digest('different-current')
    const bytes = Buffer.from(JSON.stringify(changed)); value.packetArtifact.sha256 = digest(bytes)
    value.packetDigest = digest(JSON.stringify(stable(changed))); value.currentInventoryDigest = changed.currentInventoryDigest
    expect(codes(validatePacketArtifact({ receipt: value, expected, readArtifact: () => bytes }))).toContain('PACKET_BINDING_MISMATCH')
  })

  test('binds metadata-only authority through packet and receipt projections', async () => {
    const { validatePacketArtifact } = await loadPacket(); const expected = binding(); const value = receipt()
    expected.metadataOnlyChanges = ['docs/handoff.md']; value.metadataOnlyChanges = ['docs/handoff.md']
    const changed = packet(); changed.metadataOnlyChanges = ['docs/other.md']
    const bytes = Buffer.from(JSON.stringify(changed)); value.packetArtifact.sha256 = digest(bytes)
    value.packetDigest = digest(JSON.stringify(stable(changed)))
    expect(codes(validatePacketArtifact({ receipt: value, expected, readArtifact: () => bytes })))
      .toContain('PACKET_BINDING_MISMATCH')
  })

  test('rejects omission or drift in every consumer-required dispatch binding', async () => {
    const { validatePacketArtifact } = await loadPacket(); const expected = binding()
    for (const field of ['rootSessionId', 'sessionIdentityAssurance', 'handoffPath', 'transitionReceiptPath', 'personalRepository', 'personalInstallationDigest', 'workItemIds', 'workItems', 'redTests', 'greenChanges', 'requiredEvidence', 'rollbacks', 'dependencies',
      'ownedPaths', 'protectedForeignPaths', 'nonGoals', 'implementationPlan', 'readinessResult', 'planReviews', 'planApproval', 'closureGateHook']) {
      const changed = packet(); delete changed[field]
      const bytes = Buffer.from(JSON.stringify(changed)); const value = receipt()
      value.packetArtifact.sha256 = digest(bytes); value.packetDigest = digest(JSON.stringify(stable(changed))); delete value[field]
      expect(codes(validatePacketArtifact({ receipt: value, expected, readArtifact: () => bytes })), field)
        .toContain('PACKET_BINDING_MISMATCH')
    }
  })

  test('recomputes every plan digest and delegates reference asset verification to repository bytes', async () => {
    const { verifyRepositoryBindings } = await loadPacket()
    const bytes = new Map([['plan.md', Buffer.from('plan')], ['reference.json', Buffer.from('{"files":[]}')], ['asset.bin', Buffer.from('asset')]])
    const contract = { approvedPlan: { digestSet: binding().planDigestSet }, reference: { manifestPath: 'reference.json', sha256: digest(bytes.get('reference.json')) } }
    const referenceValidator = ({ readBytes }) => readBytes('asset.bin').equals(bytes.get('asset.bin')) ? { valid: true, issues: [] } : { valid: false, issues: [{ code: 'ASSET_MISMATCH' }] }
    const result = verifyRepositoryBindings({ contract, stage: { id: '0', milestone: 'Reviewed milestone' }, readRepositoryBytes: path => bytes.get(path), referenceValidator })
    expect(result).toMatchObject({ valid: true, binding: { stageId: '0', milestone: 'Reviewed milestone', planDigestSet: binding().planDigestSet, referenceDigest: contract.reference.sha256 } })
    bytes.set('plan.md', Buffer.from('changed'))
    expect(codes(verifyRepositoryBindings({ contract, stage: { id: '0', milestone: 'Reviewed milestone' }, readRepositoryBytes: path => bytes.get(path), referenceValidator }))).toContain('PLAN_DIGEST_MISMATCH')
  })
})
