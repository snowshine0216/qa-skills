import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { verifyPreviousSnapshot } from '../../verify-snapshot.mjs'
import {
  runOfflineSuite,
  writeEvaluationArtifacts,
} from '../../../../qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/suiteRunner.mjs'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..')
const corpusRoot = resolve(repoRoot, 'skills/qa-plan-orchestrator/benchmarks/knowledge-corpus')
let temporaryRoot
let evaluationRoot

describe('snapshot rollback rehearsal', () => {
  beforeAll(async () => {
    temporaryRoot = await mkdtemp(resolve(tmpdir(), 'strategy-knowledge-snapshot-'))
    evaluationRoot = resolve(temporaryRoot, 'evaluations')
    const result = await runOfflineSuite(corpusRoot, 'all')
    await Promise.all([
      writeEvaluationArtifacts(resolve(evaluationRoot, 'all-1'), result),
      writeEvaluationArtifacts(resolve(evaluationRoot, 'all-2'), result),
    ])
  })

  afterAll(async () => {
    await rm(temporaryRoot, { recursive: true, force: true })
  })

  it('loads the prior evaluation twice without mutating its digest', async () => {
    const result = await verifyPreviousSnapshot(repoRoot, evaluationRoot)
    expect(result.valid).toBe(true)
    expect(result.immutable).toBe(true)
    expect(result.unchanged).toBe(true)
    expect(result.network_attempts).toBe(0)
  })

  it('does not depend on the gitignored repository verification tree', async () => {
    const source = await readFile(new URL('../../../../../tools/knowledge-dashboard/test/readers.test.mjs', import.meta.url), 'utf8')
    expect(source).not.toContain("resolve(repoRoot, 'output', 'verification'")
    expect(source).not.toContain('output/verification/confluence-corpus/s6')
  })
})
