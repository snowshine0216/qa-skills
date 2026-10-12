import { readRecoveredAuthorityBytes } from './fixtures/recoveredAuthority.mjs'
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { describe, expect, test, vi } from 'vitest'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
const execFileAsync = promisify(execFile); const loadCheck = () => import('../../scripts/check.mjs')
const valid = { valid: true, issues: [] }; const ready = { ready: true, issues: [] }
const issue = code => ({ code, requirementId: 'R15', evidenceId: 'A0.1', expected: 'expected', actual: 'actual' })
const requirementSource = 'docs/plans/customer-defect-trends-recovery/requirements-and-evidence.md'
const dispatchBindings = (contract, stage) => ({ schema: 'cdt-stage-dispatch/v1', workstreamId: contract.workstreamId, contractRevision: contract.revision,
  stageId: stage.id, milestone: stage.milestone, branch: stage.branch, integration: contract.repo.integration, requirementIds: [], ownedChanges: [], automated: [], visual: [],
  approvedPlan: { path: contract.approvedPlan.path, digestSet: [] }, reference: { path: contract.reference.manifestPath, sha256: 'c'.repeat(64) },
  model: { requested: { role: contract.modelPolicy.role, model: contract.modelPolicy.model, reasoningEffort: contract.modelPolicy.reasoningEffort }, configured: contract.modelPolicy,
    loaded: contract.modelPolicy, resolved: contract.modelPolicy, fallback: contract.modelPolicy.fallback, status: 'runtime resolution verified' },
  modelStatus: 'runtime resolution verified', bounded: true, nextStageAllowed: false, predecessor: null,
  workItemIds: [], workItems: [], redTests: [], greenChanges: [], requiredEvidence: [], rollbacks: [], dependencies: [],
  ownedPaths: [], protectedForeignPaths: [], nonGoals: ['No Stage 1.'], implementationPlan: { schemaVersion: 'implementation-plan/v1' }, implementationPlanSha256: 'd'.repeat(64), readinessResult: { ready: true },
  planReviews: [{ reviewType: 'cold-implementer' }, { reviewType: 'cross-stage' }], planApproval: { decision: 'approved' },
  contractSha256: 'e'.repeat(64), closureGateHook: { argv: ['node'] }, packetDigest: 'a'.repeat(64) })
const fixture = overrides => {
  const stage = { id: '0', milestone: 'Stage 0 milestone', branch: 'codex/cdt-recovery-s0', ownedChanges: [], automated: [], visual: [] }
  const contract = { workstreamId: 'customer-defect-trends-recovery', revision: 1, requirements: [],
    requirementBaseline: { sourcePath: requirementSource }, approvedPlan: { path: 'plan.md', digestSet: [] }, reference: { manifestPath: 'reference.json' },
    repo: { integration: 'codex/cdt-recovery', finalBase: 'main' }, modelPolicy: { role: 'implementer', model: 'gpt-5.6-sol', reasoningEffort: 'high', fallback: 'forbidden-without-user-change' }, stages: { 0: stage } }
  const receipts = { packetDigest: 'a'.repeat(64), approval: {}, sourceInventory: {}, testRuns: [], visualArtifacts: [],
    dispatchBindings: dispatchBindings(contract, stage), allowedChanges: [], reviewedDispositions: [], baselineInventory: { digest: 'b'.repeat(64) },
    topology: { acceptedHeadSha: 'head', acceptedBase: 'codex/cdt-recovery', expectedPrNumber: null } }
  const outputs = []
  return {
    argv: ['--stage', '0'],
    readJson: async path => path.includes('execution-contract') ? contract : receipts,
    readArtifact: () => Buffer.from('artifact'),
    readText: async () => 'requirements authority',
    write: value => outputs.push(value),
    outputs,
    validators: {
      validateContract: () => valid,
      assessReadiness: () => ready,
      validateReceipts: () => valid,
      validateApproval: () => valid,
      verifyRequirementBaselineSource: () => valid,
      verifyRepositoryBindings: () => ({ ...valid, binding: { stageId: '0', milestone: stage.milestone, planDigestSet: [], referenceDigest: 'c'.repeat(64) } }),
      validatePacketArtifact: () => ({ ...valid, packetDigest: 'a'.repeat(64) }),
      validateOwnershipEvidence: () => ({ ...valid, ownership: { digest: 'e'.repeat(64) } }),
      validateModelPolicy: () => valid,
      validateTopology: () => valid,
      adaptBrowserCapture: () => ({ ...valid, receipt: {} }),
    },
    collectCurrentInventory: async () => ({ digest: 'c'.repeat(64) }),
    readRepositoryState: async () => ({ actual: { headBranch: stage.branch, headSha: 'head', pr: null }, defaultBranch: 'main', protectedBranches: ['main'] }),
    readModelState: async () => ({ configured: contract.modelPolicy, loaded: contract.modelPolicy, resolved: contract.modelPolicy, retry: null }),
    ...overrides,
  }
}
describe('runCheck', () => {
  test('returns exit 0 with the typed read-only gate result', async () => {
    const { runCheck } = await loadCheck()
    const options = fixture()
    const result = await runCheck(options)
    expect(result).toEqual({ exitCode: 0, output: { status: 'valid', stageId: '0', gate: 'stage-evidence', issues: [] } })
    expect(options.outputs).toEqual([result.output])
  })
  test.each([
    ['missing stage argument', { argv: [] }, 2, 'INVALID_INVOCATION'],
    ['missing contract', { readJson: async () => { throw new Error('ENOENT') } }, 2, 'MISSING_CONTRACT'],
    ['incomplete readiness', { validators: { assessReadiness: () => ({ ready: false, issues: [issue('MISSING_RED_INPUT')] }) } }, 3, 'MISSING_RED_INPUT'],
    ['incomplete receipt', { validators: { validateReceipts: () => ({ valid: false, issues: [issue('ZERO_TESTS_DISCOVERED')] }) } }, 3, 'ZERO_TESTS_DISCOVERED'],
    ['topology mismatch', { validators: { validateContract: () => ({ valid: false, issues: [issue('INVALID_STAGE_BRANCH')] }) } }, 4, 'INVALID_STAGE_BRANCH'],
    ['stale identity', { validators: { validateReceipts: () => ({ valid: false, issues: [issue('STALE_EVIDENCE_BINDING')] }) } }, 4, 'STALE_EVIDENCE_BINDING'],
    ['invalid approval', { validators: { validateApproval: () => ({ valid: false, issues: [issue('USER_APPROVAL_REQUIRED')] }) } }, 4, 'USER_APPROVAL_REQUIRED'],
  ])('returns typed failure for %s', async (_label, overrides, exitCode, code) => {
    const { runCheck } = await loadCheck()
    const base = fixture()
    const mergedValidators = { ...base.validators, ...overrides.validators }
    const result = await runCheck({ ...base, ...overrides, validators: mergedValidators })
    expect(result.exitCode).toBe(exitCode)
    expect(result.output.issues.map(row => row.code)).toContain(code)
    expect(Object.keys(result.output.issues[0]).sort()).toEqual([
      'actual', 'code', 'evidenceId', 'expected', 'requirementId',
    ])
  })
  test('rejects an absent requested stage before reading receipts or calling validators', async () => {
    const { runCheck } = await loadCheck(); const base = fixture(); const validateContract = vi.fn(() => valid)
    const readJson = vi.fn(async path => path.includes('execution-contract') ? { ...await base.readJson(path), stages: {} } : (() => { throw new Error('must not read receipts') })())
    const result = await runCheck({ ...base, readJson, validators: { ...base.validators, validateContract } })
    expect(result).toMatchObject({ exitCode: 4, output: { issues: [expect.objectContaining({ code: 'REQUESTED_STAGE_MISSING' })] } })
    expect(readJson).toHaveBeenCalledTimes(1); expect(validateContract).not.toHaveBeenCalled()
  })
  test('binds repository bytes, inventory, model dispatch and current topology into closure checks', async () => {
    const { runCheck } = await loadCheck(); const base = fixture()
    const validators = { ...base.validators, verifyRepositoryBindings: vi.fn(base.validators.verifyRepositoryBindings),
      validatePacketArtifact: vi.fn(base.validators.validatePacketArtifact), validateOwnershipEvidence: vi.fn(base.validators.validateOwnershipEvidence),
      validateModelPolicy: vi.fn(base.validators.validateModelPolicy), validateTopology: vi.fn(base.validators.validateTopology) }
    const current = { digest: 'd'.repeat(64) }; const collectCurrentInventory = vi.fn(async () => current)
    const result = await runCheck({ ...base, validators, collectCurrentInventory })
    expect(result.exitCode).toBe(0); expect(validators.verifyRepositoryBindings).toHaveBeenCalledWith(expect.objectContaining({ contract: expect.any(Object), stage: expect.objectContaining({ id: '0' }), readRepositoryBytes: expect.any(Function) }))
    expect(validators.validatePacketArtifact).toHaveBeenCalledWith(expect.objectContaining({ expected: expect.objectContaining({ milestone: 'Stage 0 milestone', baselineInventoryDigest: 'b'.repeat(64), currentInventoryDigest: 'd'.repeat(64), ownershipDigest: 'e'.repeat(64) }) }))
    expect(validators.validateOwnershipEvidence).toHaveBeenCalledWith(expect.objectContaining({ currentInventory: current }))
    expect(validators.validateModelPolicy).toHaveBeenCalledWith(expect.objectContaining({ requested: expect.objectContaining({ model: 'gpt-5.6-sol' }) }))
    expect(validators.validateTopology).toHaveBeenCalledWith({ expected: expect.objectContaining({ integration: 'codex/cdt-recovery', defaultBranch: 'main', protectedBranches: ['main'] }), actual: expect.any(Object) })
  })
  test('adapts declared browser captures before exact receipt validation', async () => {
    const { runCheck } = await loadCheck(); const base = fixture(); const visual = { id: 'E0.1' }
    const captureReceipt = { evidenceId: 'E0.1' }; const adaptBrowserCapture = vi.fn(() => ({ ...valid, receipt: captureReceipt }))
    const validateReceipts = vi.fn(() => valid); base.validators.adaptBrowserCapture = adaptBrowserCapture; base.validators.validateReceipts = validateReceipts
    const contract = await base.readJson('execution-contract'); contract.stages[0].visual = [visual]
    const receipts = await base.readJson('receipt'); receipts.dispatchBindings.visual = [visual]
    receipts.browserCaptures = [{ evidenceId: 'E0.1', schema: 'cdt-browser-capture/v1' }]
    base.readJson = async path => path.includes('execution-contract') ? contract : receipts
    const result = await runCheck(base)
    expect(result.exitCode).toBe(0); expect(adaptBrowserCapture).toHaveBeenCalled()
    expect(validateReceipts).toHaveBeenCalledWith(expect.objectContaining({ receipts: expect.objectContaining({ visualArtifacts: [captureReceipt] }) }))
  })
  test('resolves an actual capture-shaped receipt artifact beneath its explicit evidence root', async () => {
    const root = await mkdtemp(join(tmpdir(), 'cdt-evidence-root-'))
    try {
      const [{ runCheck }, { validateReceipts }, { adaptBrowserCapture }] = await Promise.all([
        loadCheck(), import('../../scripts/lib/evidence/receipts.mjs'), import('../../scripts/lib/evidence/browserCapture.mjs')])
      const base = fixture(); const contract = await base.readJson('execution-contract'); const baseReceipt = await base.readJson('receipt'); const bytes = Buffer.from('desktop evidence')
      contract.stages[0].visual = [{ id: 'E0.1', artifactKinds: ['png-desktop'], expectedVisibleClaims: [] }]
      const binding = { stageId: '0', milestone: contract.stages[0].milestone, planDigestSet: [], referenceDigest: 'c'.repeat(64),
        allowedChanges: [], baselineInventoryDigest: 'b'.repeat(64), currentInventoryDigest: 'c'.repeat(64), ownershipDigest: 'e'.repeat(64),
        reviewedDispositions: [], modelPolicy: contract.modelPolicy, topology: { ...baseReceipt.topology,
          stageBranch: contract.stages[0].branch, integration: contract.repo.integration } }
      const dispatch = { ...baseReceipt.dispatchBindings, visual: contract.stages[0].visual }
      const receipt = { ...baseReceipt, schema: 'cdt-stage-receipt/v1', stageId: '0',
        dispatchBindings: dispatch, bindings: { ...dispatch, ...binding },
        browserCaptures: [{ schema: 'cdt-browser-capture/v1', stageId: '0', evidenceId: 'E0.1', mode: 'candidate-isolated', sourceMode: 'persisted-fixture',
          url: 'http://candidate/', primaryJourneyId: 'J-DESKTOP',
          realInstanceAcceptance: false, liveInstance: { status: 'unavailable' }, unresolvedLimits: ['real-instance-acceptance-open'],
          journeys: [{ journeyId: 'J-DESKTOP', navigatedUrl: 'http://candidate/' }], observations: [{ claimId: 'desktop-visible' }],
          artifacts: [{ path: 'artifacts/desktop.png', sha256: createHash('sha256').update(bytes).digest('hex'), kind: 'png-desktop' }] }] }
      await mkdir(join(root, 'artifacts')); await writeFile(join(root, 'artifacts/desktop.png'), bytes)
      const receiptPath = join(root, 'stage-receipt.json'); await writeFile(receiptPath, JSON.stringify(receipt))
      const { readArtifact: _fixtureArtifact, ...options } = base
      const result = await runCheck({ ...options, argv: ['--stage', '0', '--receipts', receiptPath],
        readJson: async path => path.includes('execution-contract') ? contract : JSON.parse(await readFile(path, 'utf8')),
        validators: { ...base.validators, validateReceipts, adaptBrowserCapture } })
      expect(result).toMatchObject({ exitCode: 0, output: { issues: [] } })
    } finally { await rm(root, { recursive: true, force: true }) }
  })
  test('does not execute captured commands or mutate Git status', async () => {
    const root = await mkdtemp(join(tmpdir(), 'cdt-check-readonly-'))
    try {
      await execFileAsync('git', ['init', '--initial-branch=main', root], { timeout: SMALL_BINARY_TIMEOUT_MS })
      const before = (await execFileAsync('git', ['-C', root, 'status', '--porcelain'], { timeout: SMALL_BINARY_TIMEOUT_MS })).stdout
      const options = fixture()
      const originalRead = options.readJson
      options.readJson = async path => {
        const value = await originalRead(path)
        return path.includes('execution-contract') ? value : {
          ...value,
          testRuns: [{ command: ['git', '-C', root, 'add', '-A'] }],
        }
      }
      const { runCheck } = await loadCheck()
      await runCheck(options)
      const after = (await execFileAsync('git', ['-C', root, 'status', '--porcelain'], { timeout: SMALL_BINARY_TIMEOUT_MS })).stdout
      expect(after).toBe(before)
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
  test('rejects a self-consistent alternate R11 contract against original source authority', async () => {
    const [{ runCheck }, { verifyRequirementBaselineSource }] = await Promise.all([
      loadCheck(), import('../../scripts/lib/contract/schema.mjs'),
    ])
    const contractPath = 'docs/plans/customer-defect-trends-recovery/execution-contract.json'
    const authorityContract = JSON.parse(await readFile(contractPath, 'utf8'))
    const alternate = structuredClone(authorityContract)
    const baseline = alternate.requirementBaseline.entries.find(({ id }) => id === 'R11')
    baseline.acceptanceText = `${baseline.acceptanceText} Alternate self-consistent claim.`
    baseline.acceptanceTextDigest = createHash('sha256').update(baseline.acceptanceText).digest('hex')
    alternate.requirements.find(({ id }) => id === 'R11').acceptanceTextDigest = baseline.acceptanceTextDigest
    const base = fixture()
    const result = await runCheck({
      ...base,
      argv: ['--stage', '0', '--contract', 'alternate.json', '--receipts', 'receipt.json'],
      repositoryRoot: process.cwd(),
      readJson: async path => path === 'alternate.json' ? alternate : base.readJson(path),
      readText: async path => readRecoveredAuthorityBytes(path).toString('utf8'),
      validators: { ...base.validators, verifyRequirementBaselineSource },
    })
    expect(result.exitCode).toBe(4)
    expect(result.output.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'REQUIREMENT_SOURCE_BASELINE_MISMATCH' }),
    ]))
  })
  test('returns a typed identity failure when the authoritative source is unreadable', async () => {
    const { runCheck } = await loadCheck()
    const base = fixture({ readText: async () => { throw new Error('EACCES') } })
    const result = await runCheck(base)
    expect(result.exitCode).toBe(4)
    expect(result.output.issues).toEqual([
      expect.objectContaining({ code: 'MISSING_REQUIREMENT_SOURCE', actual: 'EACCES' }),
    ])
  })
})
