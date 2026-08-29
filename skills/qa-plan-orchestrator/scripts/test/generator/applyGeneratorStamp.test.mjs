import { afterEach, describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { applyGeneratorStamp } from '../../lib/generator/applyGeneratorStamp.mjs'

const APPLY = fileURLToPath(new URL('../../lib/generator/applyGeneratorStamp.mjs', import.meta.url))
const dirs = []
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'fqpo-generator-stamp-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true })
})

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function writeState(runDir, task, run) {
  writeFileSync(join(runDir, 'task.json'), `${JSON.stringify(task, null, 2)}\n`)
  writeFileSync(join(runDir, 'run.json'), `${JSON.stringify(run, null, 2)}\n`)
}

describe('applyGeneratorStamp', () => {
  it('fresh empty runDir + unset env writes generator simplified on both files', async () => {
    const runDir = tempDir()
    await applyGeneratorStamp({ featureId: 'BCIN-NEW', runDir, env: {}, verb: 'generate' })
    expect(readJson(join(runDir, 'task.json')).generator).toBe('simplified')
    expect(readJson(join(runDir, 'run.json')).generator).toBe('simplified')
  })

  it('existing stamp + disagreeing env throws and does not change disk', async () => {
    const runDir = tempDir()
    const task = {
      feature_id: 'BCIN-STAMP',
      current_phase: 'phase_1_evidence',
      generator: 'simplified',
    }
    const run = { generator: 'simplified', run_key: 'keep-me' }
    writeState(runDir, task, run)
    const beforeTask = readFileSync(join(runDir, 'task.json'), 'utf8')
    const beforeRun = readFileSync(join(runDir, 'run.json'), 'utf8')

    await expect(applyGeneratorStamp({
      featureId: 'BCIN-STAMP',
      runDir,
      env: { FQPO_GENERATOR: 'comprehensive' },
      verb: 'resume',
    })).rejects.toThrow(/simplified/)

    expect(readFileSync(join(runDir, 'task.json'), 'utf8')).toBe(beforeTask)
    expect(readFileSync(join(runDir, 'run.json'), 'utf8')).toBe(beforeRun)
  })

  it('first-entry CLI comprehensive + receipt stamps both files', async () => {
    const runDir = tempDir()
    await applyGeneratorStamp({
      featureId: 'BCIN-CAMP',
      runDir,
      env: {
        FQPO_GENERATOR: 'comprehensive',
        FQPO_GENERATOR_CLI: '1',
        PLAN_QUALITY_ORCHESTRATOR_RECEIPT: '/tmp/receipt.json',
      },
      verb: 'generate',
    })
    expect(readJson(join(runDir, 'task.json')).generator).toBe('comprehensive')
    expect(readJson(join(runDir, 'run.json')).generator).toBe('comprehensive')
  })

  it('stamped comprehensive omit-keep does not need the receipt', async () => {
    const runDir = tempDir()
    writeState(runDir, {
      feature_id: 'BCIN-KEEP',
      current_phase: 'phase_7_finalization',
      generator: 'comprehensive',
    }, { run_key: 'keep-comp', generator: 'comprehensive' })

    const result = await applyGeneratorStamp({
      featureId: 'BCIN-KEEP',
      runDir,
      env: {},
      verb: 'resume',
    })
    expect(result.action).toBe('keep')
    expect(readJson(join(runDir, 'task.json')).generator).toBe('comprehensive')
  })

  it('unstamped finalized-shaped task + CLI comprehensive refuses', async () => {
    const runDir = tempDir()
    writeState(runDir, {
      feature_id: 'BCIN-FINAL',
      current_phase: 'phase_7_finalization',
    }, { run_key: 'final-run' })
    const beforeTask = readFileSync(join(runDir, 'task.json'), 'utf8')

    await expect(applyGeneratorStamp({
      featureId: 'BCIN-FINAL',
      runDir,
      env: {
        FQPO_GENERATOR: 'comprehensive',
        FQPO_GENERATOR_CLI: '1',
        PLAN_QUALITY_ORCHESTRATOR_RECEIPT: '/tmp/receipt.json',
      },
      verb: 'resume',
    })).rejects.toThrow(/--generator comprehensive/)

    expect(readFileSync(join(runDir, 'task.json'), 'utf8')).toBe(beforeTask)
    expect(readJson(join(runDir, 'task.json')).generator).toBeUndefined()
  })

  it('unstamped shared-prefix resume + omit stamps simplified', async () => {
    const runDir = tempDir()
    writeState(runDir, {
      feature_id: 'BCIN-LIVE',
      current_phase: 'phase_0_runtime_setup',
    }, { run_key: 'live-run' })

    await applyGeneratorStamp({
      featureId: 'BCIN-LIVE',
      runDir,
      env: {},
      verb: 'resume',
    })
    expect(readJson(join(runDir, 'task.json')).generator).toBe('simplified')
    expect(readJson(join(runDir, 'run.json')).generator).toBe('simplified')
  })

  it('unstamped later-phase resume + omit throws and writes nothing', async () => {
    const runDir = tempDir()
    writeState(runDir, {
      feature_id: 'BCIN-LATE',
      current_phase: 'phase_4_5_xf_audit',
    }, { run_key: 'late-run' })
    const beforeTask = readFileSync(join(runDir, 'task.json'), 'utf8')
    const beforeRun = readFileSync(join(runDir, 'run.json'), 'utf8')

    await expect(applyGeneratorStamp({
      featureId: 'BCIN-LATE',
      runDir,
      env: {},
      verb: 'resume',
    })).rejects.toThrow(/new run/)

    expect(readFileSync(join(runDir, 'task.json'), 'utf8')).toBe(beforeTask)
    expect(readFileSync(join(runDir, 'run.json'), 'utf8')).toBe(beforeRun)
  })

  it('unstamped generate with current_phase set throws', async () => {
    const runDir = tempDir()
    writeState(runDir, {
      feature_id: 'BCIN-GEN',
      current_phase: 'phase_0_runtime_setup',
    }, { run_key: 'gen-run' })
    const beforeTask = readFileSync(join(runDir, 'task.json'), 'utf8')

    await expect(applyGeneratorStamp({
      featureId: 'BCIN-GEN',
      runDir,
      env: {},
      verb: 'generate',
    })).rejects.toThrow(/current_phase=phase_0_runtime_setup/)

    expect(readFileSync(join(runDir, 'task.json'), 'utf8')).toBe(beforeTask)
    expect(existsSync(join(runDir, 'task.json'))).toBe(true)
    expect(readJson(join(runDir, 'task.json')).generator).toBeUndefined()
  })

  it('unstamped finalized refine + omit stamps simplified', async () => {
    const runDir = tempDir()
    writeState(runDir, {
      feature_id: 'BCIN-REF',
      current_phase: 'phase_7_finalization',
    }, { run_key: 'ref-run' })

    await applyGeneratorStamp({
      featureId: 'BCIN-REF',
      runDir,
      env: {},
      verb: 'refine',
    })
    expect(readJson(join(runDir, 'task.json')).generator).toBe('simplified')
    expect(readJson(join(runDir, 'run.json')).generator).toBe('simplified')
  })

  it('CLI without verb is a usage error', () => {
    const result = spawnSync(process.execPath, [APPLY, 'BCIN-X', tempDir()], {
      encoding: 'utf8',
      timeout: NODE_TIMEOUT_MS,
    })
    expect(result.status).toBe(1)
    expect(`${result.stdout}${result.stderr}`).toMatch(/generate\|resume\|refine/)
  })
})
