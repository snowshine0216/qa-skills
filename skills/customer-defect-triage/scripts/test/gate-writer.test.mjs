import { describe, expect, it, vi } from 'vitest'
import { buildGateDocument, writeGateResult } from '../lib/gate-writer.mjs'

const OPTIONS = {
  stage: 1,
  decision: 'green',
  automatedIds: ['A1', 'A2', 'A3', 'A4'],
  eyeballIds: ['E1'],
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
      automatedChecks: ['A1', 'A2', 'A3', 'A4'].map((id) => ({
        id, status: 'pass', evidence: `automated/${id}.txt`,
      })),
      eyeballChecks: [{ id: 'E1', status: 'approved', evidence: 'eyeball/E1.md' }],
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

  it('refuses missing evidence before writing', async () => {
    const commit = '0123456789abcdef0123456789abcdef01234567'
    await expect(writeGateResult(OPTIONS, {
      worktreeStatus: () => '',
      headCommit: () => commit,
      readEvidence: vi.fn(async (path) => path.endsWith('A4.txt') ? null : `commit: ${commit}`),
    })).rejects.toThrow('Required gate evidence is missing: automated/A4.txt')
  })

  it('refuses evidence captured for another commit', async () => {
    await expect(writeGateResult(OPTIONS, {
      worktreeStatus: () => '',
      headCommit: () => '0123456789abcdef0123456789abcdef01234567',
      readEvidence: vi.fn(async () => 'commit: fedcba9876543210fedcba9876543210fedcba98'),
    })).rejects.toThrow('Gate evidence is stale: automated/A1.txt')
  })

  it('atomically writes a validated gate after all evidence exists', async () => {
    const mkdir = vi.fn(async () => {})
    const writeFile = vi.fn(async () => {})
    const rename = vi.fn(async () => {})
    const result = await writeGateResult(OPTIONS, {
      worktreeStatus: () => '',
      headCommit: () => '0123456789abcdef0123456789abcdef01234567',
      readEvidence: vi.fn(async () => 'commit: 0123456789abcdef0123456789abcdef01234567'),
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
