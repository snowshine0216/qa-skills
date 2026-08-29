import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { bindFrozenEvidence } from '../../lib/frozenEvidence/phaseAdapters.mjs'
import { applyGeneratorStamp } from '../../lib/generator/applyGeneratorStamp.mjs'
import { createFrozenBindFixture } from './frozenBindFixture.mjs'

const tempDirs = []
const FEATURE_ID = 'BCVE-6124'

function fixture() {
  const created = createFrozenBindFixture()
  tempDirs.push(created.root)
  return created
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function readBoundState(runDir) {
  return {
    task: readJson(join(runDir, 'task.json')),
    run: readJson(join(runDir, 'run.json')),
  }
}

afterEach(() => tempDirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })))

describe('frozen bind then generator stamp', () => {
  it('leaves first-entry current_phase null and does not write comprehensive', async () => {
    const input = fixture()

    await bindFrozenEvidence({
      featureId: FEATURE_ID, runDir: input.runDir, manifestPath: input.manifestPath, asOf: input.manifest.as_of,
    })

    const { task, run } = readBoundState(input.runDir)
    expect(task.current_phase).toBeNull()
    expect(task.generator).not.toBe('comprehensive')
    expect(run.generator).not.toBe('comprehensive')
    expect(Object.hasOwn(task, 'generator')).toBe(false)
    expect(Object.hasOwn(run, 'generator')).toBe(false)
  })

  it('stamps simplified on both files after bind when env is unset', async () => {
    const input = fixture()
    await bindFrozenEvidence({
      featureId: FEATURE_ID, runDir: input.runDir, manifestPath: input.manifestPath, asOf: input.manifest.as_of,
    })

    await applyGeneratorStamp({ featureId: FEATURE_ID, runDir: input.runDir, env: {} })

    const { task, run } = readBoundState(input.runDir)
    expect(task.generator).toBe('simplified')
    expect(run.generator).toBe('simplified')
    expect(task.current_phase).toBeNull()
  })

  it('refuses first-entry comprehensive after bind when CLI has no campaign receipt', async () => {
    const input = fixture()
    await bindFrozenEvidence({
      featureId: FEATURE_ID, runDir: input.runDir, manifestPath: input.manifestPath, asOf: input.manifest.as_of,
    })

    await expect(applyGeneratorStamp({
      featureId: FEATURE_ID,
      runDir: input.runDir,
      env: { FQPO_GENERATOR: 'comprehensive', FQPO_GENERATOR_CLI: '1' },
    })).rejects.toThrow(/PLAN_QUALITY_ORCHESTRATOR_RECEIPT/)
  })

  it('stamps comprehensive after bind when CLI asks for Current QPO with a campaign receipt', async () => {
    const input = fixture()
    await bindFrozenEvidence({
      featureId: FEATURE_ID, runDir: input.runDir, manifestPath: input.manifestPath, asOf: input.manifest.as_of,
    })

    await applyGeneratorStamp({
      featureId: FEATURE_ID,
      runDir: input.runDir,
      env: {
        FQPO_GENERATOR: 'comprehensive',
        FQPO_GENERATOR_CLI: '1',
        PLAN_QUALITY_ORCHESTRATOR_RECEIPT: '/tmp/orchestrator-receipt.json',
      },
    })

    const { task, run } = readBoundState(input.runDir)
    expect(task.generator).toBe('comprehensive')
    expect(run.generator).toBe('comprehensive')
  })

  it('does not refuse simplified after bind', async () => {
    const input = fixture()
    await bindFrozenEvidence({
      featureId: FEATURE_ID, runDir: input.runDir, manifestPath: input.manifestPath, asOf: input.manifest.as_of,
    })

    await expect(applyGeneratorStamp({
      featureId: FEATURE_ID,
      runDir: input.runDir,
      env: { FQPO_GENERATOR: 'simplified', FQPO_GENERATOR_CLI: '1' },
    })).resolves.toMatchObject({ action: 'stamp', generator: 'simplified' })
  })
})
