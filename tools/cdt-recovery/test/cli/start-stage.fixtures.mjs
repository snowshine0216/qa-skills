import { readRecoveredAuthorityBytes } from './fixtures/recoveredAuthority.mjs'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'vitest'

const loadStart = () => import('../../scripts/start-stage.mjs')

const head = 'a'.repeat(40)

const digest = value => createHash('sha256').update(value).digest('hex')

const stable = value => Array.isArray(value) ? value.map(stable) : value && typeof value === 'object'
? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value

const planBytes = Buffer.from('# Approved plan\n### Stage 0 — Gate\n\n**Milestone:** Stage 0 only\n\n### Stage 1 — Data\n\n**Milestone:** Stage 1 only\n')

const referenceBytes = Buffer.from('{"schema":"cdt-reference-manifest/v1"}')

const handoffBytes = Buffer.from('Stage merge SHA: merge-0\n')

const identity = overrides => ({ role: 'implementer', model: 'gpt-5.6-sol', reasoningEffort: 'high', ...overrides })

const item = (id = 'S0.4', stage = '0') => ({ id, stage, requirementIds: ['R15'], currentOwner: {}, currentBehaviorEvidence: [{}], expectedBehavior: 'Dispatch is complete.',
  redTest: { path: 'test.mjs', name: 'red', input: 'input', assertion: 'fails', expected: 'RED', runnerCommand: 'npx vitest run test.mjs', greenExpected: 'GREEN' }, greenChange: { files: ['tools/cdt-recovery/scripts/start-stage.mjs'], functions: ['startStage'], callers: ['caller'], consumers: ['implementer'] },
  contract: { schema: 'implementation-plan/v1', fields: [{}], identity: 'id', states: ['ready'], unknowns: 'block', compatibility: 'exact' },
  verification: { commands: ['npx vitest run test.mjs'], expectedTests: ['red'], evidence: ['evidence/result.json'] }, rollback: 'Revert only S0.4.', dependencies: [], openDecisions: [] })

const plan = (ids = ['S0.4'], stage = '0') => ({ schemaVersion: 'implementation-plan/v1', pathIndex: [], workItems: ids.map(id => item(id, stage)) })

const planSha = value => digest(JSON.stringify(stable(value)))

const finding = (reviewType, reviewerId, sha, ids) => ({ reviewType, reviewerId, planSha256: sha, workItemIds: ids, findings: [{ issueId: `${reviewType}-complete`, reviewType, workItemIds: ids,
      decision: 'No unresolved contradiction.', evidence: ['review.json'], materiality: false, authority: 'reviewer', disposition: 'non-material', resolutionEvidence: [], readinessReviewItems: [] }] })

const closureHook = (stageId, approvedPlanSha) => ({ cwd: '.', contractPath: 'docs/contract.json', receiptPath: 'evidence/receipt.json', evidenceRoot: 'evidence',
  argv: ['node', 'tools/cdt-recovery/scripts/check.mjs', '--stage', stageId, '--contract', 'docs/contract.json', '--receipt', 'evidence/receipt.json', '--evidence-root', 'evidence'],
  expected: { schema: 'cdt-stage-gate-result/v1', status: 'ready', stageId, gate: 'stage-evidence', planSha256: approvedPlanSha, packetSha256: null, contractSha256: 'c'.repeat(64), issues: [] } })

const contract = () => ({ workstreamId: 'customer-defect-trends-recovery', revision: 1,
  approvedPlan: { path: 'docs/approved-plan.md', sha256: digest(planBytes), approvalRef: 'user-message:stage-0',
    digestSet: [{ path: 'docs/approved-plan.md', sha256: digest(planBytes), disposition: 'existing' }] },
  reference: { manifestPath: 'docs/reference.json', sha256: digest(referenceBytes) },
  repo: { integration: 'codex/cdt-recovery', finalBase: 'main', protectedBranches: [] },
  personalRepository: { rootIdentity: '/Users/test/.agents', stageBranch: 'codex/cdt-stage-workflow-s0',
    integration: 'codex/cdt-stage-workflow', baseCommit: '1'.repeat(40), installedRoot: '/Users/test/.agents',
    ownedPaths: ['skills/implementation-plan/', 'skills/stage-done/'] },
  requirements: [{ id: 'R15', stages: ['0', '1'] }, { id: 'R14', stages: ['2', '6', '7'] }],
  modelPolicy: { ...identity(), fallback: 'forbidden-without-user-change' },
  stages: { 0: { milestone: 'Stage 0 only', branch: 'codex/cdt-recovery-s0', handoffPath: 'docs/handoffs/recovery.md', transitionReceiptPath: 'docs/handoffs/evidence/recovery/s0/transition.json', workItems: ['S0.4'], ownedChanges: [{ path: 'tools/cdt-recovery/', disposition: 'proposed' }], automated: [{ id: 'A0.1' }], visual: [{ id: 'E0.1' }], decisionRefs: [] },
    1: { milestone: 'Stage 1 only', branch: 'codex/cdt-recovery-s1', handoffPath: 'docs/handoffs/recovery.md', transitionReceiptPath: 'docs/handoffs/evidence/recovery/s1/transition.json', workItems: ['S1.1'], ownedChanges: [{ path: 'stage-1/', disposition: 'proposed' }], automated: [], visual: [], decisionRefs: [] } } })

const options = (overrides = {}) => {
  const base = { contract: contract(), stageId: '0', rootSessionId: 'root-A', freshSessionAttested: false,
    predecessor: null, expectedHeadSha: head, prNumber: null, configured: identity(), loaded: identity(), resolved: null, retry: null,
    readRepositoryState: async () => ({ headBranch: 'codex/cdt-recovery-s0', headSha: head, worktreeStatus: '', pr: null }),
    readRepositoryBytes: async path => ({ 'docs/approved-plan.md': planBytes, 'docs/reference.json': referenceBytes })[path],
    readPredecessorHandoff: async () => ({ commitSha: 'handoff-commit', treeSha: 'handoff-tree', contentBytes: handoffBytes }),
    validateContract: () => ({ valid: true, issues: [] }), ...overrides }
  const stageId = String(base.stageId); const stage = base.contract.stages?.[stageId]; const ids = stage?.workItems ?? []
  const implementationPlan = overrides.implementationPlan ?? plan(ids, stageId); const sha = planSha(implementationPlan)
  const root = stage?.ownedChanges?.[0]?.path; const ownedPath = root?.endsWith('/') ? `${root}dispatch-bound.txt` : root
  return { ...base, implementationPlan, readinessResult: overrides.readinessResult ?? { ready: true, semanticReviewRequired: true, issues: [], reviewItems: [], planSha256: sha, workItemIds: ids },
    planReviews: overrides.planReviews ?? [finding('cold-implementer', 'reviewer-cold', sha, ids), finding('cross-stage', 'reviewer-cross', sha, ids)],
    planApproval: overrides.planApproval ?? { source: 'user-message', ref: 'user-message:plan-approved', decision: 'approved', scope: 'implementation-plan', stageId, planSha256: sha, workItemIds: ids },
    ownedPaths: overrides.ownedPaths ?? [ownedPath], protectedForeignPaths: overrides.protectedForeignPaths ?? ['unrelated/'],
    nonGoals: overrides.nonGoals ?? ['Do not start the next stage.'], contractSha256: overrides.contractSha256 ?? 'c'.repeat(64),
    repositoryRoot: overrides.repositoryRoot ?? '.', closureGateHook: overrides.closureGateHook ?? closureHook(stageId, base.contract.approvedPlan.sha256) }
}

const codes = result => result.issues.map(({ code }) => code)

const predecessor = overrides => ({ stageId: '0', status: 'handoff-committed', closingRootSessionId: 'root-A', merge: { sha: 'merge-0', prNumber: 42 },
  handoff: { path: 'docs/handoffs/stage-0.md', commitSha: 'handoff-commit', treeSha: 'handoff-tree', mergeSha: 'merge-0', contentSha256: digest(handoffBytes) }, ...overrides })

const repositoryRoot = new URL('../../../../', import.meta.url)

const realContract = () => JSON.parse(readFileSync(new URL('docs/plans/customer-defect-trends-recovery/execution-contract.json', repositoryRoot)))

const revisionThreeAllowedChanges = () => JSON.parse(readFileSync(
'/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-trends/recovery/2026-09-12-stage0-evidence/s0/revision-3/allowed-changes.json',
'utf8',
))

const stageTwoOptions = mutate => { const value = realContract(); mutate(value)
  return options({ contract: value, stageId: '2', rootSessionId: 'root-B', predecessor: predecessor({ stageId: '1' }),
    readRepositoryState: async () => ({ headBranch: value.stages['2'].branch, headSha: head, pr: null }),
    readRepositoryBytes: async path => readRecoveredAuthorityBytes(path),
  }) }

export { loadStart, head, digest, planBytes, referenceBytes, identity, item, plan, contract, options, codes, predecessor, realContract, revisionThreeAllowedChanges, stageTwoOptions }
