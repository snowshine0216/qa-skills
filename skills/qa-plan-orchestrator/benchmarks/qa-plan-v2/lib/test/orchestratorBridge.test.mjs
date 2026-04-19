import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { readFile, rm } from 'node:fs/promises'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeFile } from 'node:fs/promises'
import {
  createSpawnManifest,
  waitForAgentCompletion,
  validateExpectedOutputs,
} from '../orchestratorBridge.mjs'

describe('orchestratorBridge - manifest creation', () => {
  let tempDir

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'orchestrator-test-'))
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  it('should create spawn manifest for phase execution', async () => {
    const manifestPath = await createSpawnManifest({
      runDir: tempDir,
      phaseId: 'phase4a',
      featureId: 'TEST-123',
      round: 2,
    })

    expect(manifestPath).toBe(join(tempDir, 'spawn_manifest.json'))

    const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
    expect(manifest).toEqual({
      agent_name: 'qa-plan-orchestrator',
      spawn_args: {
        phaseId: 'phase4a',
        featureId: 'TEST-123',
        runDir: tempDir,
        round: 2,
        outputFile: join(tempDir, 'qa_plan_phase4a_r2.md'),
      },
      expected_outputs: [join(tempDir, 'qa_plan_phase4a_r2.md')],
      completion_marker: join(tempDir, '.agent_complete'),
    })
  })
})

describe('orchestratorBridge - completion polling', () => {
  let tempDir

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'orchestrator-test-'))
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  it('should detect completion when marker file appears', async () => {
    const completionMarker = join(tempDir, '.agent_complete')

    setTimeout(async () => {
      await writeFile(completionMarker, 'completed', 'utf8')
    }, 100)

    const result = await waitForAgentCompletion({
      runDir: tempDir,
      timeout: 5000,
    })

    expect(result.completed).toBe(true)
    expect(result.duration).toBeGreaterThan(90)
    expect(result.duration).toBeLessThan(2000)
  })

  it('should timeout when completion marker never appears', async () => {
    const result = await waitForAgentCompletion({
      runDir: tempDir,
      timeout: 200,
    })

    expect(result.completed).toBe(false)
    expect(result.timeout).toBe(true)
    expect(result.duration).toBeGreaterThan(190)
  })
})

describe('orchestratorBridge - output validation', () => {
  let tempDir

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'orchestrator-test-'))
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  it('should validate expected outputs exist', async () => {
    const outputFile = join(tempDir, 'qa_plan_phase4a_r1.md')

    let result = await validateExpectedOutputs([outputFile])
    expect(result.valid).toBe(false)
    expect(result.missing).toEqual([outputFile])

    await writeFile(outputFile, 'test content', 'utf8')
    result = await validateExpectedOutputs([outputFile])
    expect(result.valid).toBe(true)
    expect(result.missing).toEqual([])
  })
})
