import { it, expect, beforeEach, afterEach, vi } from 'vitest'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { generateCoverageExecutionManifest } from '../../lib/coverage-contract/manifestGeneration.mjs'
import { initializeProgressStore, validateCanonicalProgress } from '../../lib/progress-tracking/progressStore.mjs'
import { readEvents } from '../../lib/unit-commit/eventsLogger.mjs'
import { seedV2RunDir, runTestPlanStage, readWaveManifest } from './fixtures/v2Dispatch.mjs'

beforeEach(() => { vi.stubEnv('QA_CLARIFICATION_LEGACY', '1') })
afterEach(() => { vi.unstubAllEnvs() })

it('public CLI resumes a valid existing legacy canonical v2 store directly into its Markdown shard wave', { timeout: 45000 }, async () => {
  const runDir = seedV2RunDir('CC-V2-DISPATCH-LEGACY-RESUME')
  try {
    const manifest = await generateCoverageExecutionManifest(runDir)
    await initializeProgressStore(runDir)
    const before = await validateCanonicalProgress(runDir)
    expect(before.checkpointPresentation).toBeNull()
    expect(before.shards.length).toBeGreaterThan(1)
    const manifestBytes = readFileSync(join(runDir, 'coverage_execution_manifest.json'))
    const descriptorBytes = readFileSync(join(runDir, 'test_progress/manifest.json'))
    const result = runTestPlanStage(runDir)
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toMatch(/SPAWN_MANIFEST:/)
    const wave = readWaveManifest(runDir)
    expect(wave.requests.map((r) => r.shard_id).sort()).toEqual(before.shards.map((s) => s.id).sort())
    expect(wave.requests.length).toBeGreaterThan(1)
    for (const request of wave.requests) {
      const shard = before.shards.find((s) => s.id === request.shard_id)
      expect(request.packet_id).toBeUndefined()
      expect(request.dispatch.agentName).toBe('qa-test-planner')
      expect(request.dispatch.args.output_format).toBe('markdown')
      expect(request.dispatch.args.output_file).toBe(join(runDir, '.staging/test_progress', `${shard.id}.md`))
      expect(readFileSync(request.dispatch.args.output_file, 'utf8')).toBe(shard.text)
      for (const check of manifest.checks.filter((c) => shard.unit_ids.includes(c.unit_id))) {
        expect(shard.text).toContain(check.check_id)
        expect(request.dispatch.args.task).toContain(check.check_id)
      }
    }
    const after = await validateCanonicalProgress(runDir)
    expect(after.checkpointPresentation).toBeNull()
    expect(after.assembledText).toBe(before.assembledText)
    expect(readFileSync(join(runDir, 'coverage_execution_manifest.json'))).toEqual(manifestBytes)
    expect(readFileSync(join(runDir, 'test_progress/manifest.json'))).toEqual(descriptorBytes)
    expect(existsSync(join(runDir, 'test_progress/checkpoints.json'))).toBe(false)
    expect(existsSync(join(runDir, '.staging/checkpoint-descriptions'))).toBe(false)
    expect((await readEvents(runDir)).filter((e) => e.kind === 'checkpoint_description_dispatched')).toEqual([])
  } finally { rmSync(runDir, { recursive: true, force: true }) }
})
