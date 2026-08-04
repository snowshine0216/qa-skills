import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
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
    const previousResult = await runOfflineSuite(corpusRoot, 'all')
    const currentResult = await runOfflineSuite(corpusRoot, 'all')
    await writeEvaluationArtifacts(resolve(evaluationRoot, 'all-1'), previousResult)
    await writeEvaluationArtifacts(resolve(evaluationRoot, 'all-2'), currentResult)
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
})
