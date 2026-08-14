import { lstat, mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { runCli } from '../../cli.mjs'
import { sha256 } from '../../lib/sha256.mjs'
import { APPROVAL_KEYS, DIRECTORY_PATH, expectedAccountIds, XUYIN_ACCOUNT_ID } from './fixtures.mjs'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../../')
const DIRECTORY = join(repoRoot, DIRECTORY_PATH)
const FIXTURE = join(repoRoot, 'skills/customer-defect-triage/scripts/test/fixtures/operator-directory-transitions.json')
const oid = 'a'.repeat(40)
const tree = 'b'.repeat(40)
const runtime = { currentCommit: () => oid, currentTree: () => tree, now: () => '2026-08-14T12:00:00.000Z' }
const unsafeKey = /(?:displayName|display|email|body|text)/i

const tempDir = (label) => mkdtemp(join(tmpdir(), `operator-${label}-`))
const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))

describe('operator review and verify commands', () => {
  it('requires the documented review and verify flags', async () => {
    const review = await runCli(['review-operator-directory'], runtime)
    const verify = await runCli(['verify-operator-directory'], runtime)
    expect(review.exitCode).toBe(1)
    expect(review.stderr).toMatch(/--directory/)
    expect(verify.exitCode).toBe(1)
    expect(verify.stderr).toMatch(/--fixture/)
  })

  it('writes the exact E2 approval key set for approved-by xuyin', async () => {
    const dir = await tempDir('review')
    const approvalPath = join(dir, 'approvals', 'operator-directory.json')
    const denied = await runCli([
      'review-operator-directory', '--directory', DIRECTORY,
      '--approval', approvalPath, '--approved-by', 'not-xuyin',
    ], runtime)
    const allowed = await runCli([
      'review-operator-directory', '--directory', DIRECTORY,
      '--approval', approvalPath, '--approved-by', 'xuyin',
    ], runtime)
    const approval = await readJson(approvalPath)
    const bytes = await readFile(DIRECTORY)
    const parent = await lstat(dirname(approvalPath))
    const file = await lstat(approvalPath)

    expect(denied.exitCode).toBe(3)
    expect(allowed.exitCode).toBe(0)
    expect(Object.keys(approval).sort()).toEqual([...APPROVAL_KEYS].sort())
    expect(approval).toMatchObject({
      schemaVersion: 'customer-defect-triage/operator-directory-approval/v1',
      candidateCommit: oid,
      candidateTree: tree,
      decision: 'approved',
      directoryPath: DIRECTORY_PATH,
      directorySha256: sha256(bytes),
      enabledAccountIds: expectedAccountIds,
      allowedRoles: ['recorded_operator', 'triage_lead'],
      reviewedBy: 'xuyin',
      approvedAt: '2026-08-14T12:00:00.000Z',
    })
    expect(approval.directoryVersion).toMatch(/^[a-f0-9]{64}$/)
    expect(approval.enabledAccountIds).toContain(XUYIN_ACCOUNT_ID)
    expect(JSON.stringify(approval)).not.toMatch(unsafeKey)
    expect(parent.mode & 0o777).toBe(0o700)
    expect(file.mode & 0o777).toBe(0o400)
  })

  it('writes a green unsafe-clean A3 result from the transitions fixture', async () => {
    const dir = await tempDir('verify')
    const approvalPath = join(dir, 'approvals', 'operator-directory.json')
    const outputDir = join(dir, 'A3')
    const reviewed = await runCli([
      'review-operator-directory', '--directory', DIRECTORY,
      '--approval', approvalPath, '--approved-by', 'xuyin',
    ], runtime)
    const verified = await runCli([
      'verify-operator-directory', '--directory', DIRECTORY,
      '--approval', approvalPath, '--fixture', FIXTURE, '--output-dir', outputDir,
    ], runtime)
    const result = await readJson(join(outputDir, 'result.json'))
    const directoryBytes = await readFile(DIRECTORY)
    const approvalBytes = await readFile(approvalPath)

    expect(reviewed.exitCode).toBe(0)
    expect(verified.exitCode).toBe(0)
    expect(result).toMatchObject({
      schemaVersion: 'customer-defect-triage/operator-directory-verification/v1',
      candidateCommit: oid,
      candidateTree: tree,
      status: 'green',
      residualFindingCount: 0,
      approvalHashMismatchCount: 0,
      newCommandBypassCount: 0,
      sameCommandSubstitutionCount: 0,
      routineChannelNameCount: 0,
      directoryApproved: true,
      directorySha256: sha256(directoryBytes),
      approvalSha256: sha256(approvalBytes),
    })
    expect(result.metrics).toEqual(expect.any(Object))
    expect(JSON.stringify(result)).not.toMatch(unsafeKey)
  })
})
