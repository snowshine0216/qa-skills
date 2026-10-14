import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { loadInvariantsDoc } from '../../lib/scenario-execution/executionDispatchManifest.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'
import { PUBLIC_INVARIANTS_DOC } from './dispatchParityFixture.mjs'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const runStagePath = resolve(scriptDir, '../../lib/pipeline/runStage.mjs')

describe('loadInvariantsDoc dispatch boundary', () => {
  const runDirs = []
  afterEach(() => runDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })))

  const withRunDir = async (content, assertion) => {
    const runDir = mkdtempSync(join(tmpdir(), 'invariants-shape-'))
    runDirs.push(runDir)
    if (content !== undefined) writeFileSync(join(runDir, 'invariants.json'), content)
    await assertion(runDir)
  }

  it('allows a missing document and accepts the two valid document shapes', async () => {
    await withRunDir(undefined, async (runDir) => {
      await expect(loadInvariantsDoc(runDir)).resolves.toBeNull()
    })
    await withRunDir(JSON.stringify([]), async (runDir) => {
      await expect(loadInvariantsDoc(runDir)).resolves.toEqual([])
    })
    await withRunDir(JSON.stringify(PUBLIC_INVARIANTS_DOC), async (runDir) => {
      await expect(loadInvariantsDoc(runDir)).resolves.toEqual(PUBLIC_INVARIANTS_DOC)
    })
  })

  it.each([
    ['null', 'null'],
    ['an empty object', '{}'],
    ['a wrong-typed invariants field', '{"invariants":{}}'],
    ['a scalar', '42'],
  ])('rejects a present malformed document: %s', async (_, content) => {
    await withRunDir(content, async (runDir) => {
      await expect(loadInvariantsDoc(runDir)).rejects.toThrow(
        /invariants\.json has an invalid shape.*expected an array or \{ invariants: \[\.\.\.\] \}/,
      )
    })
  })

  it('rejects malformed invariants before entering the frozen v3 dispatch branch', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'iv3-'))
    runDirs.push(runDir)
    const task = defaultTask('PARITY-V3', '/plan.md', null, {})
    for (const stage of [
      'init', 'dependency_classification', 'profile_collection', 'test_plan', 'review',
      'user_plan_approval', 'object_creation',
    ]) task.stages[stage].status = 'completed'
    const persistedCapture = {
      c3Enabled: true,
      cliVersion: '0.1.8',
      probed_at: '2026-09-24T00:00:00.000Z',
    }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({
      ...defaultRun('PARITY-V3'),
      strategy_test_run_dir: '/tmp/strategy-run',
      capture: persistedCapture,
      probes: { c2Enabled: true, reason: 'operator opt-in' },
    }))
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({
      coverage_contract_version: 3,
    }))
    writeFileSync(join(runDir, 'invariants.json'), 'null')

    const result = spawnResilient(process.execPath, [runStagePath, 'execution', runDir], {
      env: { ...process.env, QA_EXECUTION_CONTRACT_MODE: 'enforce', RUN_ID: 'PARITY-V3' },
      encoding: 'utf8',
      timeout: NODE_TIMEOUT_MS,
    })

    expect(result.status).not.toBe(0)
    expect(result.stderr).toMatch(/invariants\.json has an invalid shape/)
    expect(JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8')).capture)
      .toEqual(persistedCapture)
  }, 45000)
})
