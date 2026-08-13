import { describe, expect, it, vi } from 'vitest'
import { requireGate } from '../lib/gate-command.mjs'

const HEAD = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
const ANCESTOR = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'

const gateDocument = (commit = HEAD) => ({
  schemaVersion: 1,
  stage: 1,
  decision: 'green',
  commit,
  automatedChecks: ['A1', 'A2', 'A3', 'A4', 'A5'].map((id) => ({
    id, status: 'pass', evidence: `automated/${id}.txt`,
  })),
  eyeballChecks: ['E1', 'E2'].map((id) => ({
    id, status: 'approved', evidence: `eyeball/${id}.md`,
  })),
  approvedBy: 'reviewer-account',
})

const deps = (overrides = {}) => ({
  home: () => '/safe',
  readJson: vi.fn(async () => gateDocument()),
  readText: vi.fn(async () => `commit: ${HEAD}`),
  currentCommit: () => HEAD,
  validateEvidenceClosure: async () => ({}),
  isCommitAccepted: () => true,
  ...overrides,
})

describe('requireGate', () => {
  it('rejects a gate for an ancestor instead of accepting any commit in history', async () => {
    await expect(requireGate(1, deps({
      readJson: vi.fn(async () => gateDocument(ANCESTOR)),
    }))).rejects.toThrow('Stage 1 gate does not name current HEAD')
  })

  it('rejects a malformed Stage 1 evidence closure even when the gate JSON claims it passed', async () => {
    await expect(requireGate(1, deps({
      validateEvidenceClosure: async () => { throw new Error('Stage 1 evidence closure is malformed, stale, or not approved') },
    }))).rejects.toThrow('Stage 1 gate evidence path is invalid')
  })

  it('rejects stale Stage 1 evidence closure', async () => {
    await expect(requireGate(1, deps({
      validateEvidenceClosure: async () => { throw new Error('Stage 1 evidence closure is malformed, stale, or not approved') },
    }))).rejects.toThrow('Stage 1 gate evidence path is invalid')
  })

  it('rejects a persisted gate with extra evidence', async () => {
    const document = gateDocument()
    document.automatedChecks = [...document.automatedChecks, {
      id: 'A6', status: 'pass', evidence: 'automated/A6.txt',
    }]

    await expect(requireGate(1, deps({
      readJson: vi.fn(async () => document),
    }))).rejects.toThrow('Stage 1 requires automated A1,A2,A3,A4,A5 and eyeball E1,E2')
  })

  it('rejects a persisted gate with duplicate evidence', async () => {
    const document = gateDocument()
    document.eyeballChecks = [...document.eyeballChecks, {
      id: 'E2', status: 'approved', evidence: 'eyeball/E2.md',
    }]

    await expect(requireGate(1, deps({
      readJson: vi.fn(async () => document),
    }))).rejects.toThrow('Stage 1 requires automated A1,A2,A3,A4,A5 and eyeball E1,E2')
  })

  it('accepts a sealed historical Stage 1 gate through the promotion verifier', async () => {
    const document = gateDocument(ANCESTOR)
    document.automatedChecks = ['A1', 'A2', 'A3', 'A4', 'A5'].map((id) => ({ id, status: 'pass', evidence: `automated/${id}/result.json` }))
    document.automatedChecks[1].evidence = 'automated/A2/vitest.json'
    document.automatedChecks[3].evidence = 'automated/A4/vitest.json'
    document.eyeballChecks = [
      { id: 'E1', status: 'approved', evidence: 'eyeball/E1/reconciliation.json' },
      { id: 'E2', status: 'approved', evidence: 'approvals/case-status-semantic-decision.json' },
    ]
    document.artifactHashes = { artifact: 'a'.repeat(64) }
    document.evidenceBindings = {}
    const validatePromotion = vi.fn(async () => ({ bootstrapCommit: HEAD }))
    await expect(requireGate(1, deps({
      readJson: vi.fn(async () => document),
      validateEvidenceClosure: async () => ({ artifactHashes: document.artifactHashes, bindings: document.evidenceBindings }),
      validatePromotion,
    }), '/safe/promotion/seal.json')).resolves.toMatchObject({ commit: ANCESTOR })
    expect(validatePromotion).toHaveBeenCalledWith(expect.objectContaining({
      closureFile: '/safe/promotion/closure.json', currentHead: HEAD,
    }))
  })

  it('does not let a promotion-seal option bypass current-head checks for Stage 2', async () => {
    const stageTwo = {
      schemaVersion: 'customer-defect-triage/stage-gate-result/v1', status: 'green', candidateCommit: ANCESTOR,
      candidateTree: 'c'.repeat(40), residualFindingCount: 0, metrics: {},
      evidence: Object.fromEntries(['A1', 'A2', 'A3', 'A4', 'A5', 'E1', 'E2'].map((id) => [id, {}])),
    }
    await expect(requireGate(2, deps({ readJson: async () => stageTwo }), '/safe/promotion/seal.json')).rejects.toThrow('Stage 2 gate does not name current HEAD')
  })

  it('reads only the active v7 Stage 2 gate result path', async () => {
    const document = { schemaVersion: 'customer-defect-triage/stage-gate-result/v1', status: 'green', candidateCommit: HEAD,
      candidateTree: 'c'.repeat(40), residualFindingCount: 0, metrics: {}, evidence: Object.fromEntries(['A1', 'A2', 'A3', 'A4', 'A5', 'E1', 'E2'].map((id) => [id, {}])) }
    const readJson = vi.fn(async () => document)
    await expect(requireGate(2, deps({ readJson }))).resolves.toBe(document)
    expect(readJson).toHaveBeenCalledWith('/safe/output/customer-defect-triage/gates/stage-2/attempts/v7/gate-result.json')
  })

  it('rejects an invalid Stage 2 active gate result', async () => {
    const document = { schemaVersion: 'customer-defect-triage/stage-gate-result/v1', status: 'red', candidateCommit: HEAD,
      candidateTree: 'c'.repeat(40), residualFindingCount: 0, metrics: {}, evidence: Object.fromEntries(['A1', 'A2', 'A3', 'A4', 'A5', 'E1', 'E2'].map((id) => [id, {}])) }
    await expect(requireGate(2, deps({ readJson: async () => document }))).rejects.toThrow('Stage 2 active gate result is invalid')
  })
})

describe('legacy gate-command Stage 5 authority', () => {
  it('does not export Stage 5 predecessor or entry-seal producers', async () => {
    const command = await import('../lib/gate-command.mjs')
    expect(command.recordStage5Predecessor).toBeUndefined()
    expect(command.sealStageEntry).toBeUndefined()
    expect(command.validateSealedStageEntry).toBeUndefined()
  })

  it('does not consult a Stage 5 predecessor or entry seal when requiring a later gate', async () => {
    const document = gateDocument()
    document.stage = 5
    document.automatedChecks = ['A1', 'A2', 'A3', 'A4'].map((id) => ({
      id, status: 'pass', evidence: `automated/${id}.txt`,
    }))
    document.eyeballChecks = ['E1', 'E2'].map((id) => ({
      id, status: 'approved', evidence: `eyeball/${id}.md`,
    }))
    const readText = vi.fn(async () => `commit: ${HEAD}`)
    await expect(requireGate(5, deps({
      readJson: vi.fn(async () => document),
      readText,
    }))).resolves.toMatchObject({ stage: 5, commit: HEAD })
    expect(readText).toHaveBeenCalled()
  })
})

