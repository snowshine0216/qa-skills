import { describe, expect, test } from 'vitest'

const loadDispatch = () => import('../../scripts/lib/contract/dispatch.mjs')
const clone = value => structuredClone(value)
const item = () => ({
  id: 'S0.4', stage: '0', requirementIds: ['R15'], currentOwner: {}, currentBehaviorEvidence: [{}], expectedBehavior: 'Complete dispatch.',
  redTest: { name: 'RED' }, greenChange: { files: ['src/dispatch.mjs'] }, contract: {},
  verification: { evidence: ['evidence/result.json'] }, rollback: 'Revert S0.4.', dependencies: [], openDecisions: [],
})
const review = (type, reviewerId, planSha256, readinessReviewItems = []) => ({
  reviewType: type, reviewerId, planSha256, workItemIds: ['S0.4'], findings: [{ issueId: `${type}-complete`, reviewType: type,
    workItemIds: ['S0.4'], decision: 'No unresolved contradiction.', evidence: ['review.json'], materiality: false,
    authority: 'reviewer', disposition: 'non-material', resolutionEvidence: [], readinessReviewItems }],
})
const fixture = async () => {
  const { canonicalValueDigest } = await loadDispatch()
  const implementationPlan = { schemaVersion: 'implementation-plan/v1', pathIndex: [], workItems: [item()] }
  const planSha256 = canonicalValueDigest(implementationPlan)
  return {
    basePacket: { schema: 'cdt-stage-dispatch/v1', stageId: '0', rootSessionId: 'root-A', sessionIdentityAssurance: 'host-provided',
      freshSessionUserRef: null, sessionObservabilityLimit: null,
      handoffPath: 'docs/handoffs/recovery.md', transitionReceiptPath: 'evidence/stage-transition.json',
      personalRepository: { rootIdentity: '/Users/test/.agents', stageBranch: 'codex/cdt-stage-workflow-s0',
        integration: 'codex/cdt-stage-workflow', baseCommit: '1'.repeat(40), installedRoot: '/Users/test/.agents',
        ownedPaths: ['skills/implementation-plan/'] },
      ownedChanges: [{ path: 'src/' }], approvedPlan: { path: 'plan.md',
      digestSet: [{ path: 'plan.md', sha256: 'a'.repeat(64) }] } },
    stage: { workItems: ['S0.4'], ownedChanges: [{ path: 'src/' }] }, implementationPlan,
    readinessResult: { ready: true, semanticReviewRequired: true, issues: [], reviewItems: [], planSha256, workItemIds: ['S0.4'] },
    planReviews: [review('cold-implementer', 'cold', planSha256), review('cross-stage', 'cross', planSha256)],
    planApproval: { source: 'user-message', ref: 'user-message:approved', decision: 'approved', scope: 'implementation-plan',
      stageId: '0', planSha256, workItemIds: ['S0.4'] },
    ownedPaths: ['src/dispatch.mjs'], protectedForeignPaths: ['legacy/'], nonGoals: ['No Stage 1.'],
    contractSha256: 'b'.repeat(64), repositoryRoot: '.',
    closureGateHook: { cwd: '.', contractPath: 'contract.json', receiptPath: 'receipt.json', evidenceRoot: 'evidence',
      argv: ['node', 'tools/cdt-recovery/scripts/check.mjs', '--stage', '0', '--contract', 'contract.json', '--receipt', 'receipt.json', '--evidence-root', 'evidence'],
      expected: { schema: 'cdt-stage-gate-result/v1', status: 'ready', stageId: '0', gate: 'stage-evidence',
        planSha256: 'a'.repeat(64), packetSha256: null, contractSha256: 'b'.repeat(64), issues: [] } },
  }
}
const codes = result => result.issues.map(row => row.code)

describe('canonical dispatch contract', () => {
  test('emits a consumer-complete canonical dispatch packet', async () => {
    const { createDispatchPacket, canonicalValueDigest, packetCore, dispatchPacketIssues } = await loadDispatch()
    const result = createDispatchPacket(await fixture())
    expect(result).toMatchObject({ valid: true, issues: [], packet: {
      workItemIds: ['S0.4'], workItems: [item()], implementationPlan: { schemaVersion: 'implementation-plan/v1' },
      personalRepository: { stageBranch: 'codex/cdt-stage-workflow-s0', integration: 'codex/cdt-stage-workflow' },
      redTests: [{ workItemId: 'S0.4', name: 'RED' }], greenChanges: [{ workItemId: 'S0.4', files: ['src/dispatch.mjs'] }],
      requiredEvidence: [{ workItemId: 'S0.4', evidence: ['evidence/result.json'] }],
      rollbacks: [{ workItemId: 'S0.4', rollback: 'Revert S0.4.' }], dependencies: [{ workItemId: 'S0.4', dependencies: [] }],
    } })
    expect(result.packet.packetDigest).toBe(canonicalValueDigest(packetCore(result.packet)))
    expect(result.packet.closureGateHook.expected.packetSha256).toBe(result.packet.packetDigest)
    expect(dispatchPacketIssues(result.packet)).toEqual([])
  })

  test('freezes the exact stage metadata-only declaration into dispatch', async () => {
    const { createDispatchPacket, dispatchPacketIssues } = await loadDispatch(); const value = await fixture()
    value.stage.metadataOnlyChanges = ['docs/handoffs/stage-1.md']
    value.basePacket.metadataOnlyChanges = [...value.stage.metadataOnlyChanges]
    const result = createDispatchPacket(value)
    expect(result.packet.metadataOnlyChanges).toEqual(value.stage.metadataOnlyChanges)
    value.stage.metadataOnlyChanges[0] = 'changed-after-dispatch.md'
    expect(result.packet.metadataOnlyChanges).toEqual(['docs/handoffs/stage-1.md'])
    expect(dispatchPacketIssues(result.packet)).toEqual([])
    const missing = await fixture(); missing.stage.metadataOnlyChanges = ['docs/handoffs/stage-1.md']
    expect(codes(createDispatchPacket(missing))).toContain('METADATA_ONLY_BINDING_MISMATCH')
  })

  test.each([
    ['plan schema', value => { value.implementationPlan.schemaVersion = 'legacy/v1' }, 'IMPLEMENTATION_PLAN_SELECTION_MISMATCH'],
    ['selected item ID', value => { value.implementationPlan.workItems[0].id = 'S1.1' }, 'IMPLEMENTATION_PLAN_SELECTION_MISMATCH'],
    ['item stage', value => { value.implementationPlan.workItems[0].stage = '1' }, 'WORK_ITEM_STAGE_MISMATCH'],
    ['readiness status', value => { value.readinessResult.ready = false }, 'READINESS_BINDING_MISMATCH'],
    ['readiness issues', value => { value.readinessResult.issues = [{ code: 'BLOCKED' }] }, 'READINESS_BINDING_MISMATCH'],
    ['readiness digest', value => { value.readinessResult.planSha256 = 'c'.repeat(64) }, 'READINESS_BINDING_MISMATCH'],
    ['duplicate reviewers', value => { value.planReviews[1].reviewerId = value.planReviews[0].reviewerId }, 'REVIEWS_NOT_INDEPENDENT'],
    ['open material finding', value => { value.planReviews[0].findings[0].disposition = 'open-material'; value.planReviews[0].findings[0].materiality = true }, 'OPEN_MATERIAL_REVIEW'],
    ['approval source', value => { value.planApproval.source = 'agent' }, 'PLAN_APPROVAL_MISMATCH'],
    ['approval digest', value => { value.planApproval.planSha256 = 'c'.repeat(64) }, 'PLAN_APPROVAL_MISMATCH'],
    ['empty owned paths', value => { value.ownedPaths = [] }, 'INVALID_OWNED_PATHS'],
    ['owned traversal', value => { value.ownedPaths = ['../src/file.mjs'] }, 'INVALID_OWNED_PATHS'],
    ['outside allowlist', value => { value.ownedPaths = ['other/file.mjs'] }, 'OWNED_PATH_OUTSIDE_STAGE'],
    ['foreign traversal', value => { value.protectedForeignPaths = ['../legacy'] }, 'INVALID_PROTECTED_FOREIGN_PATHS'],
    ['owned/foreign overlap', value => { value.protectedForeignPaths = ['src/'] }, 'OWNED_FOREIGN_PATH_OVERLAP'],
    ['empty non-goals', value => { value.nonGoals = [] }, 'INVALID_NON_GOALS'],
    ['hook argv', value => { value.closureGateHook.argv[3] = '1' }, 'INVALID_CLOSURE_GATE_HOOK'],
    ['hook schema', value => { value.closureGateHook.expected.schema = 'legacy/v1' }, 'INVALID_CLOSURE_GATE_EXPECTATION'],
    ['hook status', value => { value.closureGateHook.expected.status = 'blocked' }, 'INVALID_CLOSURE_GATE_EXPECTATION'],
    ['hook plan digest', value => { value.closureGateHook.expected.planSha256 = 'c'.repeat(64) }, 'INVALID_CLOSURE_GATE_EXPECTATION'],
    ['hook contract digest', value => { value.closureGateHook.expected.contractSha256 = 'c'.repeat(64) }, 'INVALID_CLOSURE_GATE_EXPECTATION'],
  ])('blocks %s drift before packet creation', async (_label, mutate, expectedCode) => {
    const { createDispatchPacket } = await loadDispatch(); const value = clone(await fixture()); mutate(value)
    const result = createDispatchPacket(value)
    expect(result).toMatchObject({ valid: false, packet: null }); expect(codes(result)).toContain(expectedCode)
  })

  test('requires every structural review item to be accounted for by independent review evidence', async () => {
    const { createDispatchPacket } = await loadDispatch(); const value = await fixture()
    value.readinessResult.reviewItems = [{ evidenceId: 'S0.4', code: 'FIELD_DEFINITION_REVIEW_REQUIRED' }]
    expect(codes(createDispatchPacket(value))).toContain('READINESS_REVIEW_UNACCOUNTED')
    for (const row of value.planReviews) row.findings[0].readinessReviewItems = value.readinessResult.reviewItems
    expect(createDispatchPacket(value).valid).toBe(true)
  })

  test('allows an external receipt only when it is confined to the absolute evidence root', async () => {
    const { createDispatchPacket } = await loadDispatch(); const value = await fixture()
    const root = '/tmp/cdt-evidence/s0'; const receipt = `${root}/stage-receipt.json`
    value.closureGateHook = { ...value.closureGateHook, receiptPath: receipt, evidenceRoot: root,
      argv: ['node', 'tools/cdt-recovery/scripts/check.mjs', '--stage', '0', '--contract', 'contract.json',
        '--receipt', receipt, '--evidence-root', root] }
    expect(createDispatchPacket(value).valid).toBe(true)
    value.closureGateHook.receiptPath = '/tmp/outside.json'
    value.closureGateHook.argv[7] = '/tmp/outside.json'
    expect(codes(createDispatchPacket(value))).toContain('INVALID_CLOSURE_GATE_HOOK')
  })

  test('rejects omitted or tampered session and transition-path identities after packet resigning', async () => {
    const { createDispatchPacket, canonicalValueDigest, packetCore, dispatchPacketIssues } = await loadDispatch()
    const original = createDispatchPacket(await fixture()).packet
    for (const field of ['rootSessionId', 'sessionIdentityAssurance', 'handoffPath', 'transitionReceiptPath']) {
      const packet = clone(original); delete packet[field]
      packet.packetDigest = canonicalValueDigest(packetCore(packet)); packet.closureGateHook.expected.packetSha256 = packet.packetDigest
      expect(codes({ issues: dispatchPacketIssues(packet) }), field).toContain('INVALID_TRANSITION_BINDING')
    }
  })

  test('rejects a tampered personal repository declaration after packet resigning', async () => {
    const { createDispatchPacket, canonicalValueDigest, packetCore, dispatchPacketIssues } = await loadDispatch()
    const packet = clone(createDispatchPacket(await fixture()).packet)
    packet.personalRepository.stageBranch = packet.personalRepository.integration
    packet.packetDigest = canonicalValueDigest(packetCore(packet)); packet.closureGateHook.expected.packetSha256 = packet.packetDigest
    expect(codes({ issues: dispatchPacketIssues(packet) })).toContain('INVALID_PERSONAL_REPOSITORY')
  })

  test('represents open material reviews but blocks them and requires concrete resolved evidence', async () => {
    const { createDispatchPacket } = await loadDispatch(); const open = await fixture()
    open.planReviews[0].findings[0] = { ...open.planReviews[0].findings[0], materiality: true,
      disposition: 'open-material', resolutionEvidence: [] }
    expect(codes(createDispatchPacket(open))).toContain('OPEN_MATERIAL_REVIEW')
    const prose = await fixture(); prose.planReviews[0].findings[0] = { ...prose.planReviews[0].findings[0], materiality: true,
      disposition: 'resolved', resolutionEvidence: ['authority prose only'] }
    expect(codes(createDispatchPacket(prose))).toContain('INVALID_REVIEW_RESOLUTION')
    prose.planReviews[0].findings[0].resolutionEvidence = [{ revision: 'abc123', files: ['src/dispatch.mjs'], tests: ['dispatch rejects drift'] }]
    expect(createDispatchPacket(prose).valid).toBe(true)
  })
})
