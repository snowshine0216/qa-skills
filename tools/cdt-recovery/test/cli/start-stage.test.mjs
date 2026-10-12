import { readRecoveredAuthorityBytes } from './fixtures/recoveredAuthority.mjs'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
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
describe('startStage', () => {
  test('emits one bounded Stage 0 packet after read-only bootstrap validation', async () => {
    const result = await (await loadStart()).startStage(options())
    expect(result.allowed).toBe(true); expect(result.issues).toEqual([])
    expect(result.packet).toMatchObject({
      schema: 'cdt-stage-dispatch/v1', stageId: '0', milestone: 'Stage 0 only',
      workItemIds: ['S0.4'], workItems: [item()], requirementIds: ['R15'], bounded: true, nextStageAllowed: false,
      modelStatus: 'configuration verified; runtime resolution unobservable',
      rootSessionId: 'root-A', sessionIdentityAssurance: 'host-provided',
      handoffPath: 'docs/handoffs/recovery.md', transitionReceiptPath: 'docs/handoffs/evidence/recovery/s0/transition.json',
      personalRepository: contract().personalRepository,
      approvedPlan: { approvalRef: 'user-message:stage-0', digestSet: [{ path: 'docs/approved-plan.md', sha256: digest(planBytes), disposition: 'existing' }] },
      reference: { path: 'docs/reference.json', sha256: digest(referenceBytes) },
    })
    expect(result.packet.workItems).not.toContain('S1.1')
  })
  test('preserves approved plan dispositions for downstream dispatch and packet bindings', async () => {
    const value = contract()
    value.approvedPlan.digestSet[0].disposition = 'historical'

    const result = await (await loadStart()).startStage(options({ contract: value }))

    expect(result.allowed).toBe(true)
    expect(result.packet.approvedPlan.digestSet).toEqual(value.approvedPlan.digestSet)
  })
  test.each([
    ['invalid contract', { validateContract: () => ({ valid: false, issues: [{ code: 'INVALID_SCHEMA' }] }) }, 'INVALID_SCHEMA'],
    ['absent stage', { stageId: '99' }, 'STAGE_NOT_FOUND'],
    ['wrong branch', { readRepositoryState: async () => ({ headBranch: 'main', headSha: head, pr: null }) }, 'STAGE_BRANCH_MISMATCH'],
    ['loaded model mismatch', { loaded: identity({ model: 'gpt-5.6-terra' }) }, 'LOADED_MODEL_MISMATCH'],
    ['missing Stage 0 handoff for Stage 1', { stageId: '1', readRepositoryState: async () => ({ headBranch: 'codex/cdt-recovery-s1', headSha: head, pr: null }) }, 'PREDECESSOR_HANDOFF_REQUIRED'],
    ['same closing root for Stage 1', {
      stageId: '1', rootSessionId: 'root-A', freshSessionAttested: true,
      freshSessionUserRef: 'user-message:cannot-override-host', sessionObservabilityLimit: 'host identity available',
      predecessor: predecessor(),
      readRepositoryState: async () => ({ headBranch: 'codex/cdt-recovery-s1', headSha: head, pr: null }),
    }, 'FRESH_ROOT_SESSION_REQUIRED'],
    ['missing session identity and attestation', { rootSessionId: null, freshSessionAttested: false }, 'SESSION_IDENTITY_REQUIRED'],
    ['bare freshness boolean', { rootSessionId: null, freshSessionAttested: true }, 'SESSION_ATTESTATION_REQUIRED'],
  ])('blocks %s before dispatch', async (_label, overrides, code) => {
    const { startStage } = await loadStart()
    const result = await startStage(options(overrides))
    expect(result.allowed).toBe(false); expect(codes(result)).toContain(code); expect(result.packet).toBeNull()
  })
  test('allows explicit operator-attested freshness when host root identity is unavailable', async () => {
    const result = await (await loadStart()).startStage(options({
      rootSessionId: null, freshSessionAttested: true,
      freshSessionUserRef: 'user-message:fresh-root',
      sessionObservabilityLimit: 'host root-session identity unavailable',
    }))
    expect(result).toMatchObject({ allowed: true, packet: {
      sessionIdentityAssurance: 'operator-attested', freshSessionUserRef: 'user-message:fresh-root',
      sessionObservabilityLimit: 'host root-session identity unavailable',
    } })
  })
  test.each([
    ['approved plan bytes drift', 'docs/approved-plan.md', Buffer.from('changed plan'), 'APPROVED_PLAN_DIGEST_MISMATCH'],
    ['reference manifest bytes drift', 'docs/reference.json', Buffer.from('changed reference'), 'REFERENCE_DIGEST_MISMATCH'],
  ])('rejects %s before dispatch', async (_label, path, changed, code) => {
    const base = options()
    const originalRead = base.readRepositoryBytes
    const { startStage } = await loadStart()
    const result = await startStage({
      ...base,
      readRepositoryBytes: async candidate => candidate === path ? changed : originalRead(candidate),
    })
    expect(result.allowed).toBe(false)
    expect(codes(result)).toContain(code)
  })
  test('rejects a contract milestone absent from the approved plan bytes', async () => {
    const altered = contract(); altered.stages['0'].milestone = 'Unapproved replacement milestone'
    const result = await (await loadStart()).startStage(options({ contract: altered }))
    expect(result.allowed).toBe(false)
    expect(codes(result)).toContain('MILESTONE_NOT_APPROVED')
  })
  test('rejects borrowing a different stage milestone from the approved plan', async () => {
    const altered = contract(); altered.stages['0'].milestone = 'Stage 1 only'
    const result = await (await loadStart()).startStage(options({ contract: altered }))
    expect(result.allowed).toBe(false)
    expect(codes(result)).toContain('MILESTONE_NOT_APPROVED')
  })
  test('rejects drift in a member of the reference manifest digest set', async () => {
    const memberBytes = Buffer.from('approved reference member')
    const manifestBytes = Buffer.from(JSON.stringify({
      derivativeRoot: 'docs/reference', acceptanceInputs: [],
      files: [{ relativePath: 'asset.txt', sourcePath: null, derivativeSha256: digest(memberBytes) }],
    }))
    const changed = contract()
    changed.reference.sha256 = digest(manifestBytes)
    const base = options({ contract: changed })
    const originalRead = base.readRepositoryBytes
    const { startStage } = await loadStart()
    const result = await startStage({
      ...base,
      readRepositoryBytes: async path => {
        if (path === 'docs/reference.json') return manifestBytes
        if (path === 'docs/reference/asset.txt') return Buffer.from('drifted member')
        return originalRead(path)
      },
    })
    expect(result.allowed).toBe(false)
    expect(codes(result)).toContain('REFERENCE_MEMBER_DIGEST_MISMATCH')
  })
  test('verifies committed predecessor handoff identities and carries them into dispatch', async () => {
    const result = await (await loadStart()).startStage(options({
      stageId: '1', rootSessionId: 'root-B', predecessor: predecessor(),
      readRepositoryState: async () => ({ headBranch: 'codex/cdt-recovery-s1', headSha: head, pr: null }),
    }))
    expect(result).toMatchObject({
      allowed: true,
      packet: { predecessor: predecessor(), rootSessionId: 'root-B' },
    })
  })
  test('rejects a committed predecessor handoff whose bytes do not match its receipt', async () => {
    const result = await (await loadStart()).startStage(options({
      stageId: '1', rootSessionId: 'root-B', predecessor: predecessor(),
      readPredecessorHandoff: async () => ({
        commitSha: 'handoff-commit', treeSha: 'handoff-tree', contentBytes: Buffer.from('different'),
      }),
      readRepositoryState: async () => ({ headBranch: 'codex/cdt-recovery-s1', headSha: head, pr: null }),
    }))
    expect(result.allowed).toBe(false); expect(codes(result)).toContain('PREDECESSOR_HANDOFF_DIGEST_MISMATCH')
  })
  test('does not call a dispatcher or any branch mutation', async () => {
    const calls = []
    const result = await (await loadStart()).startStage(options({
      readRepositoryState: async () => { calls.push('read-state'); return { headBranch: 'codex/cdt-recovery-s0', headSha: head, pr: null } },
      dispatch: () => calls.push('dispatch'),
      switchBranch: () => calls.push('switch'),
    }))
    expect(result.allowed).toBe(true)
    expect(calls).toEqual(['read-state'])
  })
  test('real Stage 0 dispatch admits the three revision-3 authorized plan edits', async () => {
    const authorizedPlanEdits = [
      'docs/plans/2026-09-12-customer-defect-trends-recovery.md',
      'docs/plans/customer-defect-trends-recovery/stage-delivery-implementation.md',
      'docs/plans/customer-defect-trends-recovery/workflow-hardening.md',
    ]
    const authorizedPaths = new Set(revisionThreeAllowedChanges().map(row => row.path))
    expect(authorizedPlanEdits.every(path => authorizedPaths.has(path))).toBe(true)
    const value = realContract()
    const result = await (await loadStart()).startStage(options({
      contract: value,
      ownedPaths: authorizedPlanEdits,
      readRepositoryBytes: async path => readRecoveredAuthorityBytes(path),
    }))
    expect(result.issues).toEqual([])
    expect(result.packet).toMatchObject({ ownedPaths: authorizedPlanEdits })
  })
  test.each([
    ['pending', value => Object.assign(value.decisionGates[0], { status: 'pending-user-decision', userDecisionRef: null })],
    ['rejected', value => Object.assign(value.decisionGates[0], { status: 'rejected', userDecisionRef: 'user-message:nav-rejected' })],
    ['missing', value => { value.decisionGates = [] }],
    ['conflict', value => { value.decisionGates.push({ ...value.decisionGates[0] }) }],
  ])('blocks real Stage 2 %s navigation decision before repository reads', async (_label, mutate) => {
    const calls = []; const input = stageTwoOptions(mutate)
    input.readRepositoryState = async () => { calls.push('read-state'); return null }
    const result = await (await loadStart()).startStage(input)
    expect(result).toMatchObject({ allowed: false, packet: null })
    expect(codes(result)).toContain('PENDING_DECISION_GATE')
    expect(calls).toEqual([])
  })
  test('allows real Stage 2 only after a distinct separately approved decision', async () => {
    const input = stageTwoOptions(value => Object.assign(value.decisionGates[0], { status: 'approved', userDecisionRef: 'user-message:nav-approved' }))
    const result = await (await loadStart()).startStage(input)
    expect(result.allowed).toBe(true); expect(result.packet).toMatchObject({ stageId: '2', requirementIds: ['R06', 'R07', 'R08', 'R09', 'R14', 'R15'] })
  })
})
