import { loadStart, head, digest, planBytes, referenceBytes, identity, item, plan, contract, options, codes, predecessor } from './start-stage.fixtures.mjs'

import { describe, expect, test } from 'vitest'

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
})

describe('startStage', () => {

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
})

describe('startStage', () => {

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
})
