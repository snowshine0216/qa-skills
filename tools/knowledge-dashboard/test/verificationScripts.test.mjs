import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { probeMainEvaluationState } from './verifyRealMainEvalState.mjs'
import { verifyRootBoundary } from './assertNoProductionWorktreeOutputAccess.mjs'
import { designVersion, expectedKnowledgeOpsIds, matrixProjects, representativeScreenshots, summarizeEvidence, verifyEvidenceDirectory } from './browser/knowledgeOpsEvidence.mjs'

const roots = []
const freshRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-verification-'))
  roots.push(root)
  return root
}
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

describe('stage-one verification helpers', () => {
  it('distinguishes a genuinely absent evaluation root from an empty one', async () => {
    const mainRoot = freshRoot()
    await expect(probeMainEvaluationState({ mainRoot })).resolves.toMatchObject({ state: 'absent', entry_count: 0 })
    mkdirSync(join(mainRoot, 'output', 'knowledge-corpus'), { recursive: true })
    await expect(probeMainEvaluationState({ mainRoot })).resolves.toMatchObject({ state: 'empty', entry_count: 0 })
  })

  it('proves all mutable dashboard roots are main-output-owned when code runs elsewhere', () => {
    const mainRoot = freshRoot()
    const codeRoot = freshRoot()
    expect(verifyRootBoundary({ mainRoot, codeRoot })).toMatchObject({
      valid: true,
      linked_worktree: true,
      forbidden_worktree_output_paths: [],
    })
  })
})

const completeResults = () => expectedKnowledgeOpsIds.flatMap(id => matrixProjects.map(project => ({ id, project, status: 'passed', retry: 0, duration_ms: 1 })))

const writeEvidenceFixture = root => {
  const summary = summarizeEvidence(completeResults())
  writeFileSync(join(root, 'results.json'), JSON.stringify({ status: 'passed', summary }))
  writeFileSync(join(root, 'design-version.txt'), `${designVersion}\n`)
  writeFileSync(join(root, 'console.txt'), 'Unexpected console diagnostics: 0\n')
  writeFileSync(join(root, 'failed-requests.json'), '[]\n')
  writeFileSync(join(root, 'review-summary.md'), representativeScreenshots.join('\n'))
  for (const path of representativeScreenshots) {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), 'png')
  }
}

describe('knowledge ops Stage 7 evidence contract', () => {
  it('requires exactly 78 distinct contracts across all nine projects with no retries', () => {
    const summary = summarizeEvidence(completeResults())
    expect(summary).toMatchObject({ complete: true, expected_id_count: 78, observed_id_count: 78, expected_result_count: 702, passed_result_count: 702, retry_count: 0 })
    expect(summarizeEvidence([...completeResults(), { ...completeResults()[0], retry: 1 }])).toMatchObject({ complete: false, retry_count: 1 })
  })

  it('validates the version diagnostics request log review manifest and representative screenshots', async () => {
    const root = freshRoot()
    writeEvidenceFixture(root)
    await expect(verifyEvidenceDirectory(root)).resolves.toMatchObject({ valid: true, errors: [] })
    rmSync(join(root, representativeScreenshots[0]))
    await expect(verifyEvidenceDirectory(root)).resolves.toMatchObject({ valid: false, errors: expect.arrayContaining([expect.stringContaining('missing screenshot')]) })
  })
})
