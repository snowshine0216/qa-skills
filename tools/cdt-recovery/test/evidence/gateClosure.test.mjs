import { createHash } from 'node:crypto'
import { describe, expect, test, vi } from 'vitest'

const loadGate = () => import('../../scripts/lib/evidence/gateClosure.mjs')
const hash = value => value.repeat(64)
const digest = value => createHash('sha256').update(value).digest('hex')
const modelPolicy = { role: 'implementer', model: 'gpt-5.6-sol', reasoningEffort: 'high', fallback: 'forbidden-without-user-change' }
const modelState = { configured: { role: 'implementer', model: 'gpt-5.6-sol', reasoningEffort: 'high' },
  loaded: { role: 'implementer', model: 'gpt-5.6-sol', reasoningEffort: 'high' }, resolved: null }
const dispatchBindings = () => ({
  schema: 'cdt-stage-dispatch/v1', workstreamId: 'customer-defect-trends-recovery', contractRevision: 1,
  stageId: '0', milestone: 'Stage 0', branch: 'codex/cdt-recovery-s0', integration: 'codex/cdt-recovery',
  rootSessionId: 'root-A', sessionIdentityAssurance: 'host-provided', freshSessionUserRef: null, sessionObservabilityLimit: null,
  handoffPath: 'docs/handoff.md', transitionReceiptPath: 'evidence/transition.json',
  personalRepository: { rootIdentity: '/Users/test/.agents', stageBranch: 'codex/cdt-stage-workflow-s0',
    integration: 'codex/cdt-stage-workflow', baseCommit: '1'.repeat(40), installedRoot: '/Users/test/.agents',
    ownedPaths: ['skills/implementation-plan/'] },
  requirementIds: ['R15'], ownedChanges: [{ path: 'tools/cdt-recovery/', disposition: 'proposed' }],
  automated: [{ id: 'A0.1' }], visual: [{ id: 'E0.1' }], approvedPlan: { path: 'plan.md', digestSet: [] },
  reference: { path: 'reference.json', sha256: hash('b'), digestSet: [] }, model: { requested: { model: 'gpt-5.6-sol' } },
  modelStatus: 'configuration verified; runtime resolution unobservable', bounded: true, nextStageAllowed: false,
  predecessor: null, workItemIds: ['S0.4'], workItems: [{ id: 'S0.4' }], redTests: [{ workItemId: 'S0.4' }],
  greenChanges: [{ workItemId: 'S0.4' }], requiredEvidence: [{ workItemId: 'S0.4' }],
  rollbacks: [{ workItemId: 'S0.4' }], dependencies: [{ workItemId: 'S0.4' }], ownedPaths: ['owned.mjs'],
  protectedForeignPaths: ['foreign/'], nonGoals: ['No Stage 1.'], implementationPlan: { schemaVersion: 'implementation-plan/v1' },
  implementationPlanSha256: hash('c'), readinessResult: { ready: true }, planReviews: [{ reviewType: 'cold-implementer' }, { reviewType: 'cross-stage' }],
  planApproval: { decision: 'approved' }, contractSha256: hash('d'), closureGateHook: { argv: ['node'] }, packetDigest: hash('e'),
})
const workItem = () => ({ id: 'S0.4', stage: '0', requirementIds: ['R15'], currentOwner: {}, currentBehaviorEvidence: [{}],
  expectedBehavior: 'complete', redTest: { name: 'red' }, greenChange: { files: ['owned.mjs'] }, contract: {},
  verification: { evidence: ['evidence.json'] }, rollback: 'revert', dependencies: [], openDecisions: [] })
const validPacket = async () => {
  const { createDispatchPacket, canonicalValueDigest } = await import('../../scripts/lib/contract/dispatch.mjs')
  const item = workItem(); const implementationPlan = { schemaVersion: 'implementation-plan/v1', workItems: [item] }
  const planSha256 = canonicalValueDigest(implementationPlan); const review = (reviewType, reviewerId) => ({ reviewType, reviewerId,
    planSha256, workItemIds: [item.id], findings: [{ issueId: `${reviewType}-ok`, reviewType, workItemIds: [item.id],
      decision: 'complete', evidence: ['review.json'], materiality: false, authority: 'reviewer', disposition: 'non-material',
      resolutionEvidence: [], readinessReviewItems: [] }] })
  const approvedSha = hash('a'); const contractSha256 = hash('d')
  const closureGateHook = { cwd: '.', contractPath: 'contract.json', receiptPath: 'receipt.json', evidenceRoot: 'evidence',
    argv: ['node', 'tools/cdt-recovery/scripts/check.mjs', '--stage', '0', '--contract', 'contract.json', '--receipt', 'receipt.json', '--evidence-root', 'evidence'],
    expected: { schema: 'cdt-stage-gate-result/v1', status: 'ready', stageId: '0', gate: 'stage-evidence',
      planSha256: approvedSha, packetSha256: null, contractSha256, issues: [] } }
  const basePacket = { ...dispatchBindings(), approvedPlan: { path: 'plan.md', digestSet: [{ path: 'plan.md', sha256: approvedSha }] },
    reference: { path: 'reference.json', sha256: hash('b'), digestSet: [] }, model: { requested: modelState.configured,
      configured: modelState.configured, loaded: modelState.loaded, resolved: null, fallback: modelPolicy.fallback,
      configurationDigest: undefined, status: 'configuration verified; runtime resolution unobservable' } }
  for (const field of ['workItemIds', 'workItems', 'redTests', 'greenChanges', 'requiredEvidence', 'rollbacks', 'dependencies',
    'readinessResult', 'planReviews', 'planApproval', 'closureGateHook', 'contractSha256', 'packetDigest']) delete basePacket[field]
  const result = createDispatchPacket({ basePacket, stage: { id: '0', workItems: [item.id], ownedChanges: basePacket.ownedChanges },
    implementationPlan, readinessResult: { ready: true, semanticReviewRequired: true, issues: [], reviewItems: [], planSha256, workItemIds: [item.id] },
    planReviews: [review('cold-implementer', 'cold'), review('cross-stage', 'cross')], planApproval: { source: 'user-message',
      ref: 'user-message:approved', decision: 'approved', scope: 'implementation-plan', stageId: '0', planSha256, workItemIds: [item.id] },
    ownedPaths: ['tools/cdt-recovery/owned.mjs'], protectedForeignPaths: ['foreign/'], nonGoals: ['No Stage 1.'], closureGateHook,
    contractSha256, repositoryRoot: '.' })
  if (!result.valid) throw new Error(JSON.stringify(result.issues))
  return result.packet
}
const closureFixture = async () => {
  const entry = await validPacket(); const { canonicalValueDigest, packetCore } = await import('../../scripts/lib/contract/dispatch.mjs')
  const stage = { id: '0', milestone: 'Stage 0', branch: 'codex/cdt-recovery-s0',
    handoffPath: entry.handoffPath, transitionReceiptPath: entry.transitionReceiptPath, ownedChanges: entry.ownedChanges,
    automated: entry.automated, visual: entry.visual }
  const contract = { workstreamId: entry.workstreamId, revision: entry.contractRevision, requirements: [{ id: 'R15', stages: ['0'] }],
    approvedPlan: { path: entry.approvedPlan.path }, reference: { manifestPath: entry.reference.path },
    repo: { integration: entry.integration }, personalRepository: entry.personalRepository, modelPolicy }
  const repository = { valid: true, issues: [], binding: { stageId: '0', milestone: stage.milestone,
    planDigestSet: entry.approvedPlan.digestSet, referenceDigest: entry.reference.sha256 } }
  const closure = { ...repository.binding, allowedChanges: [], baselineInventoryDigest: hash('1'), currentInventoryDigest: hash('2'),
    ownershipDigest: hash('3'), reviewedDispositions: [], modelPolicy, topology: { stageBranch: stage.branch, integration: contract.repo.integration } }
  const core = { ...entry, ...closure }; const packetDigest = canonicalValueDigest(packetCore(core))
  const packet = { ...core, packetDigest, closureGateHook: { ...core.closureGateHook,
    expected: { ...core.closureGateHook.expected, packetSha256: packetDigest } } }
  const bytes = Buffer.from(JSON.stringify(packet)); const fields = Object.keys(dispatchBindings())
  const receipts = { ...closure, dispatchBindings: Object.fromEntries(fields.map(field => [field, packet[field]])), packetDigest,
    packetArtifact: { path: 'dispatch.json', sha256: digest(bytes) }, baselineInventory: { digest: hash('1') } }
  return { packet, bytes, stage, contract, repository, receipts }
}

describe('closure dispatch binding', () => {
  test('supplies every consumer-required dispatch binding to packet validation', async () => {
    const { packetBinding } = await loadGate(); const dispatch = dispatchBindings()
    const repository = { binding: { stageId: '0', milestone: 'Stage 0', planDigestSet: [], referenceDigest: hash('b') } }
    const contract = { modelPolicy: { model: 'gpt-5.6-sol' }, repo: { integration: 'codex/cdt-recovery' } }
    const stage = { id: '0', branch: 'codex/cdt-recovery-s0' }
    const receipts = { dispatchBindings: dispatch, allowedChanges: [], baselineInventory: { digest: hash('1') }, reviewedDispositions: [], topology: {} }
    const result = packetBinding(repository, contract, stage, receipts, { digest: hash('2') }, { digest: hash('3') })
    expect(result).toEqual({ ...dispatch, ...repository.binding, allowedChanges: [], baselineInventoryDigest: hash('1'),
      currentInventoryDigest: hash('2'), ownershipDigest: hash('3'), reviewedDispositions: [], modelPolicy: contract.modelPolicy,
      topology: { stageBranch: stage.branch, integration: contract.repo.integration } })
  })

  test('rejects dispatch omission, tamper, unsafe paths, and digest drift', async () => {
    const { validateDispatchBindings } = await import('../../scripts/lib/evidence/receipts.mjs')
    const base = await closureFixture(); const validate = value => validateDispatchBindings({ ...value, model: modelState })
    expect(validate(base)).toEqual({ valid: true, issues: [] })
    const cases = [
      ['INVALID_DISPATCH_BINDINGS', value => { delete value.receipts.dispatchBindings.nonGoals }],
      ['INVALID_DISPATCH_BINDINGS', value => { value.receipts.dispatchBindings.unknown = true }],
      ['INVALID_DISPATCH_PROJECTION', value => { value.receipts.dispatchBindings.ownedPaths = ['../escape'] }],
      ['DISPATCH_BINDING_MISMATCH', value => { value.receipts.dispatchBindings.branch = 'main' }],
      ['DISPATCH_SOURCE_MISMATCH', value => { value.receipts.dispatchBindings.approvedPlan.digestSet = [] }],
      ['DISPATCH_MODEL_MISMATCH', value => { value.receipts.dispatchBindings.model.loaded.model = 'gpt-5.6-terra' }],
      ['DISPATCH_PACKET_DIGEST_MISMATCH', value => { value.receipts.dispatchBindings.packetDigest = hash('f') }],
      ['INVALID_DISPATCH_BINDINGS', value => { delete value.receipts.dispatchBindings.rootSessionId }],
    ]
    for (const [code, mutate] of cases) {
      const value = structuredClone(base); mutate(value)
      expect(validate(value).issues.map(row => row.code), code).toContain(code)
    }
  })

  test('returns dispatch issues before packet validation', async () => {
    const { evaluateClosure } = await loadGate(); const value = await closureFixture()
    delete value.receipts.dispatchBindings.nonGoals
    const validatePacketArtifact = vi.fn(); const valid = { valid: true, issues: [] }
    const outcomes = await evaluateClosure({ ...value, sourceOutcome: valid, readArtifact: () => value.bytes,
      readRepositoryBytes: () => Buffer.from('repository'), repositoryRoot: '.', collectCurrentInventory: async () => ({ digest: hash('2') }),
      readRepositoryState: async () => ({ actual: {} }), readModelState: async () => modelState, readText: async () => '',
      validators: { validateContract: () => valid, assessReadiness: () => valid, verifyRepositoryBindings: () => value.repository,
        validatePacketArtifact, validateOwnershipEvidence: () => ({ ...valid, ownership: { digest: hash('3') } }),
        adaptBrowserCapture: () => valid, validateReceipts: () => valid, validateModelPolicy: () => valid,
        validateTopology: () => valid, validateApproval: () => valid } })
    expect(outcomes.flatMap(row => row.issues).map(row => row.code)[0]).toBe('INVALID_DISPATCH_BINDINGS')
    expect(validatePacketArtifact).not.toHaveBeenCalled()
  })

  test('blocks closure without a validated personal installation receipt', async () => {
    const { evaluateClosure } = await loadGate(); const value = await closureFixture(); const valid = { valid: true, issues: [] }
    const validatePersonalInstallationReceipt = vi.fn(({ receipt }) => receipt
      ? { valid: true, digest: hash('9'), issues: [] }
      : { valid: false, digest: null, issues: [{ code: 'INVALID_PERSONAL_INSTALLATION_RECEIPT' }] })
    const outcomes = await evaluateClosure({ ...value, sourceOutcome: valid, readArtifact: () => value.bytes,
      readRepositoryBytes: () => Buffer.from('repository'), repositoryRoot: '.', collectCurrentInventory: async () => ({ digest: hash('2') }),
      readRepositoryState: async () => ({ actual: {} }), readModelState: async () => modelState, readText: async () => '',
      validators: { validateContract: () => valid, assessReadiness: () => valid, verifyRepositoryBindings: () => value.repository,
        validatePacketArtifact: () => valid, validateOwnershipEvidence: () => ({ ...valid, ownership: { digest: hash('3') } }),
        adaptBrowserCapture: () => valid, validateReceipts: () => valid, validateModelPolicy: () => valid,
        validateTopology: () => valid, validateApproval: () => valid, validatePersonalInstallationReceipt } })
    expect(outcomes.flatMap(row => row.issues).map(row => row.code)).toContain('INVALID_PERSONAL_INSTALLATION_RECEIPT')
    expect(validatePersonalInstallationReceipt).toHaveBeenCalledWith(expect.objectContaining({
      declaration: value.contract.personalRepository, receipt: undefined,
    }))
  })

  test('passes validated bindings through the real packet artifact validator', async () => {
    const [{ packetBinding }, { validatePacketArtifact }] = await Promise.all([loadGate(), import('../../scripts/lib/evidence/packet.mjs')])
    const value = await closureFixture(); const expected = packetBinding(value.repository, value.contract, value.stage,
      value.receipts, { digest: hash('2') }, { digest: hash('3') })
    expect(validatePacketArtifact({ receipt: value.receipts, expected, readArtifact: () => value.bytes }))
      .toMatchObject({ valid: true, packetDigest: value.packet.packetDigest, issues: [] })
  })

  test('Stage5 closure rejects missing tampered and unattempted fulfillment despite valid generic receipts', async () => {
    const { evaluateClosure } = await loadGate()
    const { stage5FulfillmentArtifact, unattemptedFulfillmentArtifact } = await import('../../scripts/lib/evidence/stage5FulfillmentFixture.mjs')
    const bundle = stage5FulfillmentArtifact()
    const value = await closureFixture()
    value.stage = { ...value.stage, id: '5', automated: [], visual: [{ id: 'E5.1' }, { id: 'E5.2' }] }
    const visual = (sha256) => ({ evidenceId: 'x', mode: 'live', sourceMode: 'live', artifacts: [{ path: bundle.path, sha256, kind: 'fulfillment' }] })
    const visuals = (sha256) => [{ ...visual(sha256), evidenceId: 'E5.1' }, { ...visual(sha256), evidenceId: 'E5.2' }]
    value.receipts = { ...value.receipts, testRuns: [], visualArtifacts: visuals(bundle.sha256) }
    const readOf = (map) => (path) => path === value.receipts.packetArtifact.path ? value.bytes : map.get(path)?.bytes
    const valid = { valid: true, issues: [] }
    const validators = {
      validateContract: () => valid, assessReadiness: () => valid, verifyRepositoryBindings: () => value.repository,
      validatePacketArtifact: () => valid, validateOwnershipEvidence: () => ({ ...valid, ownership: { digest: hash('3') } }),
      adaptBrowserCapture: () => valid, validateReceipts: () => valid, validateModelPolicy: () => valid,
      validateTopology: () => valid, validateDispatchBindings: () => valid,
      validatePersonalInstallationReceipt: () => ({ valid: true, digest: hash('9'), issues: [] }),
      validateApproval: (input) => ({ valid: input.evidenceValid === true, issues: input.evidenceValid ? [] : [{ code: 'APPROVAL_EVIDENCE_INVALID' }] }),
    }
    const run = (receipts, reader, extra = {}) => evaluateClosure({
      ...value, ...extra, receipts, sourceOutcome: valid, readArtifact: reader,
      readRepositoryBytes: () => Buffer.from('repository'), repositoryRoot: '.',
      collectCurrentInventory: async () => ({ digest: hash('2') }),
      readRepositoryState: async () => ({ actual: {} }), readModelState: async () => modelState, readText: async () => '',
      validators: extra.validators ?? validators,
    })
    const codesOf = (outcomes) => outcomes.flatMap((row) => row.issues ?? []).map((row) => row.code)
    const accepted = await run(value.receipts, readOf(bundle.artifacts))
    expect(codesOf(accepted)).not.toContain('MISSING_STAGE5_FULFILLMENT')
    expect(accepted.some((row) => row.valid === false)).toBe(false)
    const missing = await run({ ...value.receipts, visualArtifacts: [
      { evidenceId: 'E5.1', mode: 'live', sourceMode: 'live', artifacts: [{ path: 's5/e51.png', sha256: hash('p'), kind: 'png' }] },
      { evidenceId: 'E5.2', mode: 'live', sourceMode: 'live', artifacts: [{ path: 's5/e52.png', sha256: hash('p'), kind: 'png' }] },
    ] }, readOf(bundle.artifacts))
    expect(codesOf(missing)).toContain('MISSING_STAGE5_FULFILLMENT')
    const tampered = await run(value.receipts, (path) => path === bundle.path ? Buffer.from('{"tampered":true}\n') : readOf(bundle.artifacts)(path))
    expect(codesOf(tampered)).toContain('TAMPERED_SOURCE_DIGEST')
    const unattempted = unattemptedFulfillmentArtifact(bundle)
    expect(codesOf(await run({ ...value.receipts, visualArtifacts: visuals(unattempted.sha256) }, readOf(unattempted.artifacts)))).toContain('MANDATORY_NOT_ATTEMPTED')
    const stage0 = await closureFixture()
    const prior = await run(stage0.receipts, () => stage0.bytes, { ...stage0, validators: { ...validators, validateApproval: () => valid, verifyRepositoryBindings: () => stage0.repository } })
    expect(codesOf(prior)).not.toContain('MISSING_STAGE5_FULFILLMENT')
  })

  test('Stage6 closure rejects missing tampered and unattempted fulfillment despite valid generic receipts', async () => {
    const { evaluateClosure } = await loadGate()
    const value = await closureFixture()
    value.stage = { ...value.stage, id: '6', automated: [], visual: [{ id: 'E6.1' }] }
    const claimBytes = Buffer.from(`${JSON.stringify({
      sourceObservations: [{ findingId: 'observation:25.12' }],
      associations: [],
      caseMechanisms: [],
    })}\n`)
    const uiBytes = Buffer.from('{"rendered":true}\n')
    const claimRef = { path: 's6/claims.json', sha256: digest(claimBytes) }
    const uiRef = { path: 's6/ui.json', sha256: digest(uiBytes) }
    const cases = ['BCIN-6936', 'BCIN-6968', 'BCDA-9507', 'BCDA-8065', 'BCFR-4871', 'BCED-4942']
    const attemptKinds = ['hypothesis eligibility', 'case proof search', 'action evidence']
    const fulfillment = {
      schemaVersion: 'cdt-stage6-fulfillment/v1',
      claimRows: ['25.12', '25.11', '25.08'].map((release) => ({
        release, claimKind: 'source-observation', findingId: 'observation:25.12',
        envelope: claimRef,
        apiPin: { ...claimRef, release, bundleVersion: 'bundle-s6', snapshotId: 'snapshot-s6' },
        uiCaptureRef: uiRef,
      })),
      mandatoryAttempts: cases.flatMap((caseKey) => attemptKinds.map((attemptKind) => ({
        caseKey, attemptKind, disposition: 'captured-partial',
        receiptIds: [`receipt:${caseKey}:${attemptKind}`], searchedScope: ['retained'],
        acceptedLimitationRef: null,
      }))),
      journeys: [
        ['S6-FINDINGS-ACTIONS-LIVE@recovery-desktop', 'live', false, true],
        ['S6-FINDINGS-ACTIONS-LIVE@recovery-mobile', 'live', false, true],
        ['S6-FINDINGS-ACTIONS-LIVE@recovery-desktop', 'candidate-isolated', false, false],
        ['S6-SYNTHETIC-LIFECYCLE@recovery-desktop', 'candidate-isolated', true, false],
        ['S6-FINDINGS-ACTIONS-LIVE@recovery-mobile', 'candidate-isolated', false, false],
        ['S6-SYNTHETIC-LIFECYCLE@recovery-mobile', 'candidate-isolated', true, false],
      ].map(([journeyId, mode, synthetic, realInstanceAcceptance]) => ({
        journeyId, mode, synthetic, realInstanceAcceptance, artifactDigests: [hash('a')],
      })),
      proofLineage: [],
      cStructure: {
        nodeIds: ['customer', 'change', 'artifact', 'tests', 'investigation', 'action'],
        layout: ['queue', 'pinned-case', 'supporting-evidence', 'proposed-action'],
      },
      limitations: [],
    }
    const fulfillmentBytes = Buffer.from(`${JSON.stringify(fulfillment)}\n`)
    const fulfillmentPath = 's6/stage6-fulfillment.json'
    const artifacts = new Map([
      [claimRef.path, claimBytes], [uiRef.path, uiBytes], [fulfillmentPath, fulfillmentBytes],
    ])
    const fulfillmentRef = { kind: 'fulfillment', path: fulfillmentPath, sha256: digest(fulfillmentBytes) }
    const visuals = [{ evidenceId: 'E6.1', mode: 'live', sourceMode: 'live', artifacts: [fulfillmentRef] }]
    value.receipts = { ...value.receipts, testRuns: [], visualArtifacts: visuals }
    const valid = { valid: true, issues: [] }
    const validators = {
      validateContract: () => valid, assessReadiness: () => valid, verifyRepositoryBindings: () => value.repository,
      validatePacketArtifact: () => valid, validateOwnershipEvidence: () => ({ ...valid, ownership: { digest: hash('3') } }),
      adaptBrowserCapture: () => valid, validateReceipts: () => valid, validateModelPolicy: () => valid,
      validateTopology: () => valid, validateDispatchBindings: () => valid,
      validatePersonalInstallationReceipt: () => ({ valid: true, digest: hash('9'), issues: [] }),
      validateApproval: (input) => input.evidenceValid ? valid : { valid: false, issues: [{ code: 'APPROVAL_EVIDENCE_INVALID' }] },
    }
    const reader = (map) => (path) => path === value.receipts.packetArtifact.path ? value.bytes : map.get(path)
    const run = (receipts, map) => evaluateClosure({
      ...value, receipts, sourceOutcome: valid, readArtifact: reader(map),
      readRepositoryBytes: () => Buffer.from('repository'), repositoryRoot: '.',
      collectCurrentInventory: async () => ({ digest: hash('2') }),
      readRepositoryState: async () => ({ actual: {} }), readModelState: async () => modelState,
      readText: async () => '', validators,
    })
    const codesOf = (outcomes) => outcomes.flatMap((row) => row.issues ?? []).map((row) => row.code)
    expect((await run(value.receipts, artifacts)).every((row) => row.valid)).toBe(true)
    const missing = { ...value.receipts, visualArtifacts: [{ ...visuals[0], artifacts: [] }] }
    expect(codesOf(await run(missing, artifacts))).toContain('MISSING_STAGE6_FULFILLMENT')
    const tampered = new Map(artifacts).set(fulfillmentPath, Buffer.from('{"tampered":true}\n'))
    expect(codesOf(await run(value.receipts, tampered))).toContain('TAMPERED_SOURCE_DIGEST')
    const unattempted = structuredClone(fulfillment)
    unattempted.mandatoryAttempts[0].disposition = 'not-attempted'
    const unattemptedBytes = Buffer.from(`${JSON.stringify(unattempted)}\n`)
    const unattemptedMap = new Map(artifacts).set(fulfillmentPath, unattemptedBytes)
    const unattemptedReceipts = {
      ...value.receipts,
      visualArtifacts: [{ ...visuals[0], artifacts: [{
        ...fulfillmentRef, sha256: digest(unattemptedBytes),
      }] }],
    }
    expect(codesOf(await run(unattemptedReceipts, unattemptedMap))).toContain('MANDATORY_NOT_ATTEMPTED')
  })
})
