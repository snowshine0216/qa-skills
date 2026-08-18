import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { applyGeneratorStamp } from '../../lib/generator/applyGeneratorStamp.mjs'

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
    await applyGeneratorStamp({ featureId: 'BCIN-NEW', runDir, env: {} })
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
    })).rejects.toThrow(/simplified/)

    expect(readFileSync(join(runDir, 'task.json'), 'utf8')).toBe(beforeTask)
    expect(readFileSync(join(runDir, 'run.json'), 'utf8')).toBe(beforeRun)
  })

  it('unstamped finalized-shaped task + CLI comprehensive stamps both files', async () => {
    const runDir = tempDir()
    writeState(runDir, {
      feature_id: 'BCIN-FINAL',
      current_phase: 'phase_7_finalization',
    }, { run_key: 'final-run' })

    await applyGeneratorStamp({
      featureId: 'BCIN-FINAL',
      runDir,
      env: { FQPO_GENERATOR: 'comprehensive', FQPO_GENERATOR_CLI: '1' },
    })

    expect(readJson(join(runDir, 'task.json')).generator).toBe('comprehensive')
    expect(readJson(join(runDir, 'run.json')).generator).toBe('comprehensive')
  })

  it('unstamped in-flight + omit throws and writes nothing', async () => {
    const runDir = tempDir()
    writeState(runDir, {
      feature_id: 'BCIN-LIVE',
      current_phase: 'phase_0_runtime_setup',
    }, { run_key: 'live-run' })
    const beforeTask = readFileSync(join(runDir, 'task.json'), 'utf8')
    const beforeRun = readFileSync(join(runDir, 'run.json'), 'utf8')

    await expect(applyGeneratorStamp({
      featureId: 'BCIN-LIVE',
      runDir,
      env: {},
    })).rejects.toThrow(/--generator comprehensive/)

    expect(readFileSync(join(runDir, 'task.json'), 'utf8')).toBe(beforeTask)
    expect(readFileSync(join(runDir, 'run.json'), 'utf8')).toBe(beforeRun)
    expect(existsSync(join(runDir, 'task.json'))).toBe(true)
    expect(readJson(join(runDir, 'task.json')).generator).toBeUndefined()
  })
})
