import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { prepareDispatchManifest } from '../../lib/scenario-execution/executionDispatchManifest.mjs'
import { readStageDispatches } from '../../lib/dispatch-control/stageDispatchLedger.mjs'

const requiredEnv = {
  QA_LIBRARY_DEFAULT_USER: 'test-user',
  QA_LIBRARY_DEFAULT_PASS: 'test-password',
}

const scenario = (id) => ({
  id,
  title: 'Move group in report editor',
  priority: 'P1',
  setup_steps: [{ action: 'Open the dashboard in report editor' }],
  checks: [{ check_id: `check-${id}`, status: 'pending', done: false }],
})

const manifestCheck = (unit) => ({
  check_id: unit.checks[0].check_id,
  unit_id: unit.id,
  action: 'Open the group-header kebab ▸ **Move to** ▸ **New Page** for the group',
  expected: 'It is removed from the source and present at the destination',
})

describe('prepareDispatchManifest — v2 C2 semantics reach emitted prompts', () => {
  const runDirs = []
  afterEach(() => runDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })))

  it.each([
    ['serial', 1],
    ['parallel', 2],
  ])('hydrates every %s request from the frozen manifest', async (_, laneCount) => {
    const runDir = mkdtempSync(join(tmpdir(), 'c2-'))
    runDirs.push(runDir)
    const selected = Array.from({ length: laneCount }, (__, index) => scenario(`unit-${index + 1}`))
    const path = await prepareDispatchManifest({
      runDir,
      run: {
        strategy_test_run_dir: '/tmp/strategy-run',
        probes: { c2Enabled: true },
      },
      envInfo: { url: 'https://library.test', user: 'test-user', headless: true },
      invariantsDoc: null,
      selected,
      generationFor: () => 1,
      laneCount,
      testable: selected,
      env: requiredEnv,
      coverageManifest: { checks: selected.map(manifestCheck) },
    })
    const emitted = JSON.parse(readFileSync(path, 'utf8'))
    expect(emitted.requests).toHaveLength(laneCount)
    for (const request of emitted.requests) {
      expect(request.dispatch.args.task).toMatch(/Undo \/ redo/)
      expect(request.dispatch.args.task).toMatch(/Residual sweep/)
    }
  })

  it.each([
    ['serial', 1, false],
    ['parallel', 2, true],
  ])('declares every classic managed %s request without booking a start', async (_, laneCount, parallel) => {
    const runDir = mkdtempSync(join(tmpdir(), 'el-'))
    runDirs.push(runDir)
    const selected = Array.from({ length: laneCount }, (__, index) => scenario(`unit-${index + 1}`))
    await prepareDispatchManifest({
      runDir,
      run: { strategy_test_run_dir: '/tmp/strategy-run' },
      envInfo: { url: 'https://library.test', user: 'test-user', headless: true },
      invariantsDoc: null,
      selected,
      generationFor: (unitId) => Number(unitId.at(-1)) + 1,
      laneCount,
      testable: selected,
      env: requiredEnv,
      coverageManifest: { checks: selected.map(manifestCheck) },
    })

    expect(await readStageDispatches(runDir, 'execution')).toEqual(
      expect.arrayContaining(selected.map((unit, index) => expect.objectContaining({
        stage: 'execution',
        unit_kind: 'scenario',
        unit_id: unit.id,
        generation: index + 2,
        parallel,
      }))),
    )
    expect(() => readFileSync(join(runDir, 'events.jsonl'), 'utf8')).toThrow()
  })
})
