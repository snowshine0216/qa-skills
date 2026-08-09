import { describe, expect, it, vi } from 'vitest'
import { requireGate } from '../lib/gate-command.mjs'

const HEAD = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
const ANCESTOR = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'

const gateDocument = (commit = HEAD) => ({
  schemaVersion: 1,
  stage: 1,
  decision: 'green',
  commit,
  automatedChecks: ['A1', 'A2', 'A3', 'A4'].map((id) => ({
    id, status: 'pass', evidence: `automated/${id}.txt`,
  })),
  eyeballChecks: [{ id: 'E1', status: 'approved', evidence: 'eyeball/E1.md' }],
  approvedBy: 'reviewer-account',
})

const deps = (overrides = {}) => ({
  home: () => '/safe',
  readJson: vi.fn(async () => gateDocument()),
  readText: vi.fn(async () => `commit: ${HEAD}`),
  currentCommit: () => HEAD,
  isCommitAccepted: () => true,
  ...overrides,
})

describe('requireGate', () => {
  it('rejects a gate for an ancestor instead of accepting any commit in history', async () => {
    await expect(requireGate(1, deps({
      readJson: vi.fn(async () => gateDocument(ANCESTOR)),
    }))).rejects.toThrow('Stage 1 gate does not name current HEAD')
  })

  it('rejects missing persisted evidence even when the gate JSON claims it passed', async () => {
    await expect(requireGate(1, deps({
      readText: vi.fn(async () => null),
    }))).rejects.toThrow('Stage 1 gate evidence is missing: automated/A1.txt')
  })

  it('rejects persisted evidence captured for a different commit', async () => {
    await expect(requireGate(1, deps({
      readText: vi.fn(async () => `commit: ${ANCESTOR}`),
    }))).rejects.toThrow('Stage 1 gate evidence is stale: automated/A1.txt')
  })
})
