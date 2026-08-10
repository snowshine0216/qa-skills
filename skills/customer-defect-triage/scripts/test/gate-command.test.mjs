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
})
