import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { stage7OperationsHandlers } from '../../lib/stage7/operationsHandlers.mjs'
import { bindCompletenessRuntime } from '../../lib/completeness/index.mjs'
import { runOnce } from '../../lib/operations/run-once.mjs'
import {
  baseInput, fakeRuntime, reportPath, tempOutput,
} from '../operations/fixtures.mjs'
import { COMMIT, FIXTURE_PATH, TREE } from './fixtures.mjs'

const tempDir = (label) => mkdtemp(join(tmpdir(), `cdt-a3-${label}-`))
const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))
const runtime = {
  ...fakeRuntime(),
  currentCommit: () => COMMIT,
  currentTree: () => TREE,
}

describe('verify-completeness-order A3', () => {
  it('requires --fixture and --output-dir', async () => {
    const handlers = stage7OperationsHandlers(runtime)
    const result = await handlers['verify-completeness-order']([])
    expect(result.exitCode).toBe(1)
    expect(result.stderr).toMatch(/--fixture/)
    expect(result.stderr).toMatch(/--output-dir/)
  })

  it('writes a green completeness result against a temp output dir', async () => {
    const outputDir = await tempDir('green')
    const handlers = stage7OperationsHandlers(runtime)
    const dispatched = await handlers['verify-completeness-order']([
      '--fixture', FIXTURE_PATH, '--output-dir', outputDir,
    ])
    const document = await readJson(join(outputDir, 'result.json'))
    expect(dispatched.exitCode).toBe(0)
    expect(document).toMatchObject({
      schemaVersion: 'customer-defect-triage/completeness-verification/v1',
      candidateCommit: COMMIT,
      candidateTree: TREE,
      status: 'green',
      residualFindingCount: 0,
      incompleteProjectionPublishCount: 0,
      notificationBeforeCompletenessCount: 0,
      lastKnownGoodReplacementCount: 0,
      incompleteHeadlineInclusionCount: 0,
    })
    expect(document.metrics).toEqual(expect.any(Object))
    expect(JSON.stringify(document)).not.toContain('leaked-secret-token')
  })
})

describe('7.1 hook wiring', () => {
  it('leaves a run unpublished when the real gate sees missing evidence', async () => {
    const outputDir = await tempOutput('hook-incomplete')
    const input = baseInput(outputDir)
    const result = await runOnce(input, bindCompletenessRuntime(fakeRuntime()))
    const report = await readJson(result.runReportPath)
    expect(result).toEqual({ status: 'complete', runReportPath: reportPath(outputDir, input.runId) })
    expect(report.completeness).toBe('incomplete')
    expect(report.publishedProjection).toBeUndefined()
    expect(report.notified).toBe(false)
  })
})
