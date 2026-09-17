import { createHash } from 'node:crypto'
import { describe, expect, test, vi } from 'vitest'

const loadReceipts = () => import('../../scripts/lib/evidence/receipts.mjs')
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const bindings = { codeDigest: 'a'.repeat(64), sourceDigest: 'b'.repeat(64), referenceDigest: 'c'.repeat(64) }
const nodeLabels = ['Customer issue', 'Introducing change', 'Affected artifact', 'Applicable tests', 'Investigation', 'Learning action']
const stage = () => ({ id: '0', automated: [{ id: 'A0.1', expectedTests: ['unit:inventory', 'unit:receipts'] }],
  visual: [{ id: 'E0.1', expectedVisibleClaims: ['six ordered nodes'], artifactKinds: ['png'] }] })
const report = () => ({ schema: 'cdt-test-report/v1', exitCode: 0,
  discoveredTestIds: ['unit:inventory', 'unit:receipts'], executedTestIds: ['unit:inventory', 'unit:receipts'],
  passedTestIds: ['unit:inventory', 'unit:receipts'], skippedTestIds: [],
  counts: { discovered: 2, executed: 2, passed: 2, skipped: 0 } })

const fixture = () => {
  const reportBytes = Buffer.from(JSON.stringify(report())); const pngBytes = Buffer.from('reviewed png bytes')
  const artifacts = new Map([['evidence/test-report.json', reportBytes], ['evidence/six-nodes.png', pngBytes]])
  const receipts = { schema: 'cdt-stage-receipt/v1', stageId: '0', bindings: { ...bindings },
    testRuns: [{ evidenceId: 'A0.1', requirementIds: ['R15'], reportArtifact: { path: 'evidence/test-report.json', sha256: digest(reportBytes), kind: 'json' }, bindings: { ...bindings },
      discoveredTestIds: ['self-attested-fake'], executedTestIds: ['self-attested-fake'], passedTestIds: ['self-attested-fake'], exitCode: 0 }],
    visualArtifacts: [{ evidenceId: 'E0.1', requirementIds: ['R15'], mode: 'live', sourceMode: 'live', testIds: ['J-NODES-01'],
      observations: [{ claimId: 'six-node-order', nodeLabels }],
      artifacts: [{ path: 'evidence/six-nodes.png', sha256: digest(pngBytes), kind: 'png' }], bindings: { ...bindings } }] }
  return { artifacts, receipts }
}
const validate = async value => {
  const { validateReceipts } = await loadReceipts(); const data = value ?? fixture()
  return validateReceipts({ stage: stage(), receipts: data.receipts, readArtifact: path => data.artifacts.get(path) })
}
const codes = result => result.issues.map(({ code }) => code)
const setReport = (value, next, updateDigest = true) => {
  const bytes = Buffer.from(JSON.stringify(next)); value.artifacts.set('evidence/test-report.json', bytes)
  if (updateDigest) value.receipts.testRuns[0].reportArtifact.sha256 = digest(bytes)
}
const inventory = blob => { const value = { schema: 'cdt-git-inventory/v1', tracked: [{ path: 'tools/cdt-recovery/a.mjs',
  index: { blob, mode: '100644' }, worktree: { blob, mode: '100644' } }], untracked: [] }; return { ...value, digest: digest(JSON.stringify(value)) } }
const ownershipFixture = () => ({
  contract: { pathCatalog: [{ path: 'tools/cdt-recovery/', disposition: 'proposed', purpose: 'gate' }] },
  stage: { id: '0', ownedChanges: [{ path: 'tools/cdt-recovery/', disposition: 'proposed' }] },
  receipts: { baselineInventory: inventory('a'.repeat(40)), allowedChanges: [{ path: 'tools/cdt-recovery/a.mjs',
    index: { oldBlob: 'a'.repeat(40), oldMode: '100644', newBlob: 'b'.repeat(40), newMode: '100644' },
    worktree: { oldBlob: 'a'.repeat(40), oldMode: '100644', newBlob: 'b'.repeat(40), newMode: '100644' } }],
  reviewedDispositions: [{ path: 'tools/cdt-recovery/a.mjs', disposition: 'owned' }] },
  currentInventory: inventory('b'.repeat(40)),
})
const deletionFixture = () => {
  const value = ownershipFixture(); const current = { schema: 'cdt-git-inventory/v1', tracked: [], untracked: [] }
  return { ...value, receipts: { ...value.receipts, allowedChanges: [], reviewedDispositions: [] },
    currentInventory: { ...current, digest: digest(JSON.stringify(current)) } }
}

describe('validateReceipts', () => {
  test('accepts IDs, counts, exit and evidence parsed from hashed report bytes', async () => {
    expect(await validate()).toEqual({ valid: true, acceptedLimitations: [], issues: [] })
  })

  test('dispatches an accepted automated attempt before report parsing and rejects both carriers', async () => {
    const { validateReceipts } = await loadReceipts()
    const accepted = { decisionId: 'A7.2', stageId: '7', evidenceId: 'A7.2', technicalStatus: 'failed' }
    const limitation = { schema: 'cdt-stage-evidence-limitation/v1', evidenceId: 'A7.2' }
    const receipts = { schema: 'cdt-stage-receipt/v1', stageId: '7', bindings: {},
      testRuns: [{ evidenceId: 'A7.2', technicalStatus: 'failed', acceptedLimitation: limitation }], visualArtifacts: [] }
    const evidenceStage = { id: '7', automated: [{ id: 'A7.2', expectedTests: ['mandatory'] }], visual: [] }
    const validateLimitations = vi.fn(() => ({ valid: true, acceptedLimitations: [accepted], issues: [] }))
    expect(validateReceipts({ stage: evidenceStage, receipts, readArtifact: () => null, validateLimitations }))
      .toEqual({ valid: true, acceptedLimitations: [accepted], issues: [] })
    expect(validateLimitations).toHaveBeenCalledWith(expect.objectContaining({ rows: receipts.testRuns }))
    const both = structuredClone(receipts)
    both.testRuns[0].reportArtifact = { path: 'arbitrary.json', sha256: 'a'.repeat(64) }
    expect(validateReceipts({ stage: evidenceStage, receipts: both, readArtifact: () => null,
      validateLimitations }).issues.map(row => row.code)).toContain('INVALID_EVIDENCE_LIMITATION_CARRIER')
  })

  test.each([
    ['zero discovered', next => { next.discoveredTestIds = []; next.executedTestIds = []; next.passedTestIds = []; next.counts = { discovered: 0, executed: 0, passed: 0, skipped: 0 } }, 'ZERO_TESTS_DISCOVERED'],
    ['mandatory skipped', next => { next.skippedTestIds = ['unit:receipts']; next.passedTestIds = ['unit:inventory']; next.counts.skipped = 1; next.counts.passed = 1 }, 'MANDATORY_TEST_SKIPPED'],
    ['nonzero exit', next => { next.exitCode = 1 }, 'TEST_RUN_FAILED'],
    ['fabricated parsed count', next => { next.counts.executed = 9 }, 'TEST_COUNT_MISMATCH'],
  ])('rejects %s from report bytes, ignoring self-attested success arrays', async (_label, mutate, code) => {
    const value = fixture(); const next = report(); mutate(next); setReport(value, next)
    expect(codes(await validate(value))).toContain(code)
  })

  test.each([
    ['stale code binding', value => { value.receipts.testRuns[0].bindings.codeDigest = 'd'.repeat(64) }, 'STALE_EVIDENCE_BINDING'],
    ['fixture presented live', value => { value.receipts.visualArtifacts[0].sourceMode = 'candidate-isolated' }, 'FIXTURE_AS_LIVE'],
    ['arbitrary visual mode', value => { value.receipts.visualArtifacts[0].mode = 'anything' }, 'INVALID_EVIDENCE_MODE'],
    ['arbitrary source mode', value => { value.receipts.visualArtifacts[0].mode = 'candidate-isolated'; value.receipts.visualArtifacts[0].sourceMode = 'anything' }, 'INVALID_EVIDENCE_MODE'],
    ['traversal visual artifact', value => { value.receipts.visualArtifacts[0].artifacts[0].path = '../six-nodes.png' }, 'UNSAFE_ARTIFACT_PATH'],
    ['absolute report artifact', value => { value.receipts.testRuns[0].reportArtifact.path = '/tmp/report.json' }, 'UNSAFE_ARTIFACT_PATH'],
    ['null test row', value => { value.receipts.testRuns[0] = null }, 'INVALID_EVIDENCE_ROW'],
    ['duplicate evidence ID', value => { value.receipts.testRuns.push({ ...value.receipts.testRuns[0] }) }, 'DUPLICATE_EVIDENCE_ID'],
    ['unexpected evidence ID', value => { value.receipts.testRuns[0].evidenceId = 'A0.X' }, 'EVIDENCE_ID_MISMATCH'],
  ])('rejects %s with a typed issue', async (_label, mutate, code) => {
    const value = fixture(); mutate(value); expect(codes(await validate(value))).toContain(code)
  })

  test('rejects missing or changed report and visual artifact bytes', async () => {
    const missingReport = fixture(); missingReport.artifacts.delete('evidence/test-report.json')
    const changedReport = fixture(); changedReport.artifacts.set('evidence/test-report.json', Buffer.from('changed'))
    const missingVisual = fixture(); missingVisual.artifacts.delete('evidence/six-nodes.png')
    expect(codes(await validate(missingReport))).toContain('ARTIFACT_BYTES_MISSING')
    expect(codes(await validate(changedReport))).toContain('ARTIFACT_DIGEST_MISMATCH')
    expect(codes(await validate(missingVisual))).toContain('ARTIFACT_BYTES_MISSING')
  })
})

describe('validateOwnershipEvidence', () => {
  test('classifies current inventory against baseline and exact approved transitions', async () => {
    const { validateOwnershipEvidence } = await loadReceipts(); const value = ownershipFixture()
    expect(validateOwnershipEvidence(value)).toEqual({ valid: true, issues: [], ownership: expect.objectContaining({ schema: 'cdt-git-ownership/v1' }) })
  })

  test.each([
    ['duplicate transition', value => value.receipts.allowedChanges.push({ ...value.receipts.allowedChanges[0] })],
    ['null transition', value => { value.receipts.allowedChanges[0] = null }],
    ['null owned root', value => { value.stage.ownedChanges[0] = null }],
    ['traversal transition', value => { value.receipts.allowedChanges[0].path = '../a.mjs' }],
    ['arbitrary file mode', value => { value.receipts.allowedChanges[0].index.newMode = '777' }],
    ['outside reviewed path catalog', value => { value.receipts.allowedChanges[0].path = 'other/a.mjs' }],
  ])('rejects malformed ownership evidence: %s', async (_label, mutate) => {
    const { validateOwnershipEvidence } = await loadReceipts(); const value = ownershipFixture(); mutate(value)
    expect(validateOwnershipEvidence(value).issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'INVALID_ALLOWED_CHANGE' })]))
  })

  test('requires exactly one reviewed disposition for every retained changed path', async () => {
    const { validateOwnershipEvidence } = await loadReceipts(); const missing = ownershipFixture(); missing.receipts.reviewedDispositions = []
    const duplicate = ownershipFixture(); duplicate.receipts.reviewedDispositions.push({ ...duplicate.receipts.reviewedDispositions[0] })
    for (const value of [missing, duplicate]) expect(validateOwnershipEvidence(value).issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'REVIEWED_DISPOSITION_MISMATCH' })]))
  })

  test('rejects null inventory rows without throwing', async () => {
    const { validateOwnershipEvidence } = await loadReceipts(); const value = ownershipFixture(); value.currentInventory.tracked[0] = null
    const { digest: _old, ...body } = value.currentInventory; value.currentInventory.digest = digest(JSON.stringify(body))
    expect(validateOwnershipEvidence(value).issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'INVALID_INVENTORY' })]))
  })

  test('rejects a changed path whose current identity differs from the approved transition', async () => {
    const { validateOwnershipEvidence } = await loadReceipts(); const value = ownershipFixture(); value.currentInventory.tracked[0].index.blob = 'c'.repeat(40)
    const { digest: _old, ...body } = value.currentInventory; value.currentInventory.digest = digest(JSON.stringify(body))
    expect(validateOwnershipEvidence(value).issues).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'OWNERSHIP_MISMATCH' })]))
  })

  test('blocks a baseline-path deletion without an exact allowed deletion and reviewed disposition', async () => {
    const { validateOwnershipEvidence } = await loadReceipts(); const result = validateOwnershipEvidence(deletionFixture())
    expect(result).toMatchObject({ valid: false, issues: expect.arrayContaining([expect.objectContaining({ code: 'REVIEWED_DISPOSITION_MISMATCH' })]) })
    expect(result.ownership.files).toEqual([expect.objectContaining({ path: 'tools/cdt-recovery/a.mjs', disposition: 'foreign', current: { index: null, worktree: null } })])
  })

  test('accepts an explicit exact deletion with its reviewed disposition', async () => {
    const { validateOwnershipEvidence } = await loadReceipts(); const value = deletionFixture(); const old = 'a'.repeat(40)
    value.receipts.allowedChanges = [{ path: 'tools/cdt-recovery/a.mjs', index: { oldBlob: old, oldMode: '100644', newBlob: null, newMode: null },
      worktree: { oldBlob: old, oldMode: '100644', newBlob: null, newMode: null } }]
    value.receipts.reviewedDispositions = [{ path: 'tools/cdt-recovery/a.mjs', disposition: 'owned' }]
    expect(validateOwnershipEvidence(value)).toMatchObject({ valid: true, issues: [], ownership: { files: [expect.objectContaining({ disposition: 'owned' })] } })
  })
})
