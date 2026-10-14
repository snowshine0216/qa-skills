
import { execFile } from 'node:child_process'

import { promisify } from 'node:util'

const execFileAsync = promisify(execFile);

const loadCheck = () => import('../../scripts/check.mjs')

const valid = { valid: true, issues: [] };

const ready = { ready: true, issues: [] }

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

export { execFileAsync, loadCheck, valid, ready, issue, dispatchBindings, fixture }
