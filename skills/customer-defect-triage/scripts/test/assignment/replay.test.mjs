import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { replayAssignmentCommands } from '../../lib/assignment/replay.mjs'
import fixture from '../fixtures/assignment-crash-concurrency-matrix.json' with { type: 'json' }

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../../')
const FIXTURE_PATH = join(
  repoRoot,
  'skills/customer-defect-triage/scripts/test/fixtures/assignment-crash-concurrency-matrix.json',
)

describe('assignment crash and concurrency replay', () => {
  it('loads the literal A4 fixture and reports a green reconciliation', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'assign-replay-'))
    const onDisk = JSON.parse(await readFile(FIXTURE_PATH, 'utf8'))
    expect(onDisk.schemaVersion).toBe('customer-defect-triage/assignment-crash-concurrency-matrix/v1')
    expect(onDisk.cases.length).toBeGreaterThan(8)
    const result = await replayAssignmentCommands({
      fixture,
      outputDir,
      deps: {
        candidateCommit: () => 'a'.repeat(40),
        candidateTree: () => 'b'.repeat(40),
      },
    })
    const persisted = JSON.parse(await readFile(join(outputDir, 'result.json'), 'utf8'))
    expect(result).toMatchObject({
      schemaVersion: 'customer-defect-triage/assignment-command-replay/v1',
      candidateCommit: 'a'.repeat(40),
      candidateTree: 'b'.repeat(40),
      status: 'green',
      residualFindingCount: 0,
      duplicateLogicalMovementCount: 0,
      duplicateCommentWriteCount: 0,
      staleFenceWriteCount: 0,
      unreconciledSuccessCount: 0,
    })
    expect(result.metrics).toEqual(expect.any(Object))
    expect(result.commandJournalSha256).toMatch(/^[a-f0-9]{64}$/)
    expect(result.reconciliationSha256).toMatch(/^[a-f0-9]{64}$/)
    expect(persisted).toMatchObject(result)
    expect(JSON.stringify(persisted)).not.toMatch(/displayName|email|body|password|secret/i)
  })
})
