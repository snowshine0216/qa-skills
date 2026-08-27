import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { prepareDispatchManifest } from '../../lib/scenario-execution/executionDispatchManifest.mjs'
import { readStageDispatches } from '../../lib/dispatch-control/stageDispatchLedger.mjs'
import { markUnitDispatched } from '../../lib/unit-commit/runStageMarkDispatched.mjs'
import { clearStagedScreenshots } from '../../lib/unit-commit/screenshotHop.mjs'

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

  it.each([
    ['serial', 1],
    ['parallel', 2],
  ])('uses one exact owner for %s prompt and manifest staging env without destructive cleanup', async (_, laneCount) => {
    const runDir = mkdtempSync(join(tmpdir(), 'od-'))
    runDirs.push(runDir)
    const sessionOwnerDir = join(runDir, 'non-default owner')
    const selected = Array.from({ length: laneCount }, (__, index) => scenario(`unit-${index + 1}`))
    const stalePaths = selected.map((unit) => {
      const writeDir = join(sessionOwnerDir, '.playwright-cli', unit.id)
      mkdirSync(writeDir, { recursive: true })
      const stalePath = join(writeDir, '001-stale.png')
      writeFileSync(stalePath, 'stale')
      return stalePath
    })
    const failIfCleaned = async () => {
      throw new Error('manifest preparation must not clean staging')
    }

    const path = await prepareDispatchManifest({
      runDir,
      run: { strategy_test_run_dir: '/tmp/strategy-run' },
      envInfo: { url: 'https://library.test', user: 'test-user', headless: true },
      invariantsDoc: null,
      selected,
      generationFor: () => 1,
      laneCount,
      testable: selected,
      env: requiredEnv,
      coverageManifest: { checks: selected.map(manifestCheck) },
      sessionOwnerDir,
      clearStagedScreenshots: failIfCleaned,
    })

    const emitted = JSON.parse(readFileSync(path, 'utf8'))
    expect(stalePaths.every(existsSync)).toBe(true)
    for (const request of emitted.requests) {
      const stagingDir = join(sessionOwnerDir, '.playwright-cli', request.scenario_id ?? 'unit-1')
      expect(request.dispatch.args.task).toContain(`cd -- '${sessionOwnerDir}'`)
      expect(request.dispatch.args.task).toContain(`${stagingDir}/001-login.png`)
      expect(request.dispatch.env.QA_BROWSER_SCREENSHOT_DIR).toBe(stagingDir)
    }
  })

  it('clears a late writer after session reset/auth and before classic dispatch booking', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'cf-'))
    runDirs.push(runDir)
    const sessionOwnerDir = join(realpathSync(runDir), 'owner')
    const selected = [scenario('unit-1')]
    const manifestPath = await prepareDispatchManifest({
      runDir,
      run: { strategy_test_run_dir: '/tmp/strategy-run' },
      envInfo: { url: 'https://library.test', user: 'test-user', headless: true },
      invariantsDoc: null,
      selected,
      generationFor: () => 1,
      laneCount: 1,
      testable: selected,
      env: requiredEnv,
      coverageManifest: { checks: [manifestCheck(selected[0])] },
      sessionOwnerDir,
    })
    const writeDir = join(sessionOwnerDir, '.playwright-cli', 'unit-1')
    const lateScreenshot = join(writeDir, '001-late-writer.png')
    writeFileSync(lateScreenshot, 'late')
    const order = ['reset/authenticate/close-old-session']

    await markUnitDispatched({
      runDir, kind: 'scenario', unitId: 'unit-1', subagent: 'qa-scenario-executor',
      manifestPath, attempt: 1,
      clearStagedScreenshots: async (input) => {
        expect(input).toEqual({ writeDir })
        expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
        order.push('clear-unit-staging')
        return clearStagedScreenshots(input)
      },
    })
    order.push('handoff-manifest')

    expect(order).toEqual([
      'reset/authenticate/close-old-session',
      'clear-unit-staging',
      'handoff-manifest',
    ])
    expect(existsSync(lateScreenshot)).toBe(false)
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.some((event) => event.kind === 'scenario_start' && event.id === 'unit-1')).toBe(true)
  })

  it('keeps cleanup failure visible and prevents classic dispatch booking', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'cf-'))
    runDirs.push(runDir)
    const sessionOwnerDir = join(realpathSync(runDir), 'owner')
    const selected = [scenario('unit-1')]
    const manifestPath = await prepareDispatchManifest({
      runDir,
      run: { strategy_test_run_dir: '/tmp/strategy-run' },
      envInfo: { url: 'https://library.test', user: 'test-user', headless: true },
      invariantsDoc: null,
      selected,
      generationFor: () => 1,
      laneCount: 1,
      testable: selected,
      env: requiredEnv,
      coverageManifest: { checks: [manifestCheck(selected[0])] },
      sessionOwnerDir,
    })

    await expect(markUnitDispatched({
      runDir, kind: 'scenario', unitId: 'unit-1', subagent: 'qa-scenario-executor',
      manifestPath, attempt: 1,
      clearStagedScreenshots: async () => { throw new Error('visible cleanup failure') },
    })).rejects.toThrow('visible cleanup failure')
    expect(existsSync(join(runDir, 'events.jsonl'))).toBe(false)
  })
})
