import { afterEach, expect, it } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { captureExecutionFinding } from '../../lib/execution-findings/lifecycle.mjs'
import { readExecutionFindings } from '../../lib/execution-findings/storage.mjs'
import { finding } from '../run-reporting/fixtures/executionFindings.mjs'

const roots = []
afterEach(async () => { await Promise.all(roots.splice(0).map((path) => rm(path, { recursive: true, force: true }))) })
it('keeps opaque names, reference-only recipes and shared-contract prerequisites visibly partial without pausing capture', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'readiness-negative-'))
  roots.push(runDir)
  await writeFile(join(runDir, 'run.json'), JSON.stringify({ run_id: 'readiness' }))
  const negative = [
    { object_names: ['the report', 'the folder', 'the filter'] },
    { steps: ['Open fixture-revenue and repeat AC-27.'] },
    { prerequisites: ['Prepare Revenue Overview according to the shared contract.'] },
    { steps: ['Follow the procedure in resume.json.'] },
    { context: { ...finding().context, username: 'configured user' } },
  ]
  for (const [n, patch] of negative.entries()) {
    const result = await captureExecutionFinding({ runDir, secrets: [], finding: finding({
      ...patch, record_id: `negative-${n}`, observation_id: `negative-${n}`,
    }) })
    expect(result.stored).toBe(true)
    expect(result.readiness.state).toBe('partial')
    const text = await readFile(join(runDir, result.record_path), 'utf8')
    expect(text).toContain('Readiness: partial')
    expect(text).toContain('Missing details:')
  }
  expect(readExecutionFindings(runDir).failures).toEqual([])
  const complete = await captureExecutionFinding({ runDir, secrets: [], finding: finding({ record_id: 'complete', observation_id: 'complete',
    context: { ...finding().context, unit_id: 'OBS-001', check_id: 'AC-1' } }) })
  expect(complete.readiness).toEqual({ state: 'complete', reasons: [] })
})
