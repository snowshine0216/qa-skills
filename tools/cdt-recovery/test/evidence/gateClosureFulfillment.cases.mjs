import { expect, test } from 'vitest'

export const registerGateClosureFulfillmentCases = ({ loadGate, hash, digest, modelState, closureFixture }) => {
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

  test('Stage7 closure rejects missing open ledger rows despite valid generic receipts', async () => {
    const { evaluateClosure } = await loadGate()
    const value = await closureFixture()
    value.stage = { ...value.stage, id: '7', automated: [], visual: [{ id: 'E7.1' }] }
    const requirementIds = Array.from({ length: 15 }, (_, index) => `R${String(index + 1).padStart(2, '0')}`)
    const ledgerOf = (rows) => ({
      schemaVersion: 'cdt-stage7-requirement-ledger/v1',
      verificationMdSha256: digest(Buffer.from('# Stage 7 verification\n')),
      rows,
    })
    const acceptedRows = requirementIds.map((requirementId) => ({ requirementId, disposition: 'accepted' }))
    const ledgerPath = 's7/requirement-ledger.json'
    const verificationPath = 's7/verification.md'; const verificationBytes = Buffer.from('# Stage 7 verification\n')
    const pack = (ledger) => {
      const bytes = Buffer.from(`${JSON.stringify(ledger)}\n`)
      return {
        bytes,
        sha256: digest(bytes),
        receipts: {
          ...value.receipts,
          testRuns: [],
          visualArtifacts: [{
            evidenceId: 'E7.1', mode: 'live', sourceMode: 'live',
            artifacts: [{ kind: 'requirement-ledger', path: ledgerPath, sha256: digest(bytes) }],
          }],
        },
        artifacts: new Map([[ledgerPath, bytes], [verificationPath, verificationBytes]]),
      }
    }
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
    const complete = pack(ledgerOf(acceptedRows))
    expect((await run(complete.receipts, complete.artifacts)).every((row) => row.valid)).toBe(true)
    expect(codesOf(await run(complete.receipts, complete.artifacts))).not.toContain('DISPATCH_PACKET_DIGEST_MISMATCH')
    const missing = pack(ledgerOf(acceptedRows.filter((row) => row.requirementId !== 'R01')))
    const missingOutcomes = await run(missing.receipts, missing.artifacts)
    expect(missingOutcomes.some((row) => row.valid === false)).toBe(true)
    expect(codesOf(missingOutcomes)).toContain('MISSING_LEDGER_ROW')
    const open = pack(ledgerOf(acceptedRows.map((row) => (
      row.requirementId === 'R15' ? { ...row, disposition: 'open' } : row
    ))))
    const openOutcomes = await run(open.receipts, open.artifacts)
    expect(openOutcomes.some((row) => row.valid === false)).toBe(true)
    expect(codesOf(openOutcomes)).toContain('OPEN_LEDGER_ROW')
  })
}
