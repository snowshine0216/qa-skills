import { describe, expect, it, vi } from 'vitest'
import { buildGateDocument, writeGateResult } from '../lib/gate-writer.mjs'

const OPTIONS = {
  stage: 1,
  decision: 'green',
  automatedIds: ['A1', 'A2', 'A3', 'A4', 'A5'],
  eyeballIds: ['E1', 'E2'],
  approvedBy: 'xuyin',
  outputDir: '/safe/gates/stage-1',
}

describe('buildGateDocument', () => {
  it('ties approved evidence to the exact tested commit', () => {
    expect(buildGateDocument(OPTIONS, {
      commit: '0123456789abcdef0123456789abcdef01234567',
      evaluatedAt: '2026-08-03T12:00:00.000Z',
    })).toEqual({
      schemaVersion: 1,
      stage: 1,
      decision: 'green',
      evaluatedAt: '2026-08-03T12:00:00.000Z',
      commit: '0123456789abcdef0123456789abcdef01234567',
      automatedChecks: ['A1', 'A2', 'A3', 'A4', 'A5'].map((id) => ({
        id, status: 'pass', evidence: ({ A1: 'automated/A1/result.json', A2: 'automated/A2/vitest.json', A3: 'automated/A3/result.json', A4: 'automated/A4/vitest.json', A5: 'automated/A5/result.json' })[id],
      })),
      eyeballChecks: ['E1', 'E2'].map((id) => ({
        id, status: 'approved', evidence: ({ E1: 'eyeball/E1/reconciliation.json', E2: 'approvals/case-status-semantic-decision.json' })[id],
      })),
      approvedBy: 'xuyin',
    })
  })
})

describe('writeGateResult', () => {
  it('refuses to approve a dirty candidate', async () => {
    await expect(writeGateResult(OPTIONS, {
      worktreeStatus: () => ' M skills/customer-defect-triage/scripts/cli.mjs',
    })).rejects.toThrow('refuses uncommitted changes')
  })

  it('refuses dirty relevant paths even when git reports unrelated clean status text', async () => {
    await expect(writeGateResult(OPTIONS, {
      worktreeStatus: () => '',
      dirtyRelevantPaths: () => ['skills/customer-defect-triage/scripts/lib/reconcile.mjs'],
    })).rejects.toThrow('refuses uncommitted changes')
  })

  it('refuses a direct write using the obsolete Stage 1 evidence contract', async () => {
    await expect(writeGateResult({
      ...OPTIONS,
      automatedIds: ['A1', 'A2', 'A3', 'A4'],
      eyeballIds: ['E1'],
    }, {
      worktreeStatus: () => '',
    })).rejects.toThrow('Stage 1 requires automated A1,A2,A3,A4,A5 and eyeball E1,E2')
  })

  it('refuses malformed Stage 1 evidence closure before writing', async () => {
    const commit = '0123456789abcdef0123456789abcdef01234567'
    await expect(writeGateResult(OPTIONS, {
      worktreeStatus: () => '',
      headCommit: () => commit,
      validateEvidenceClosure: async () => { throw new Error('Stage 1 evidence closure is malformed, stale, or not approved') },
    })).rejects.toThrow('Stage 1 evidence closure is malformed')
  })

  it('refuses stale Stage 1 evidence closure', async () => {
    await expect(writeGateResult(OPTIONS, {
      worktreeStatus: () => '',
      headCommit: () => '0123456789abcdef0123456789abcdef01234567',
      validateEvidenceClosure: async () => { throw new Error('Stage 1 evidence closure is malformed, stale, or not approved') },
    })).rejects.toThrow('Stage 1 evidence closure is malformed')
  })

  it('atomically writes a validated gate after all evidence exists', async () => {
    const mkdir = vi.fn(async () => {})
    const writeFile = vi.fn(async () => {})
    const rename = vi.fn(async () => {})
    const result = await writeGateResult(OPTIONS, {
      worktreeStatus: () => '',
      headCommit: () => '0123456789abcdef0123456789abcdef01234567',
      readEvidence: vi.fn(async () => 'commit: 0123456789abcdef0123456789abcdef01234567'),
      validateEvidenceClosure: async () => ({}),
      mkdir, writeFile, rename, nonce: () => 'fixed',
      now: () => '2026-08-03T12:00:00.000Z',
    })

    expect(mkdir).toHaveBeenCalledWith('/safe/gates/stage-1', { recursive: true })
    expect(writeFile.mock.calls[0][0]).toBe('/safe/gates/stage-1/.gate-result.fixed.tmp')
    expect(rename).toHaveBeenCalledWith(
      '/safe/gates/stage-1/.gate-result.fixed.tmp',
      '/safe/gates/stage-1/gate-result.json'
    )
    expect(result.document.approvedBy).toBe('xuyin')
  })
})
