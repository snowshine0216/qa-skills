import { expect } from 'vitest'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { descriptionInputs, writeDescriptionDrafts } from '../../test-plan/fixtures/v2Dispatch.mjs'

const readWave = (runDir) => JSON.parse(readFileSync(join(runDir, 'spawn_manifest_test_plan.json'), 'utf8'))

/** Author only emitted packet JSON, then fill only the emitted Markdown Setup. */
export async function completeProseTestPlan(runDir, runStage) {
  let result = runStage(runDir, 'test_plan')
  expect(result.status).toBe(0)
  expect(result.stdout).toMatch(/SPAWN_MANIFEST:/)
  expect(existsSync(join(runDir, 'test_progress'))).toBe(false)
  const description = await descriptionInputs(runDir)
  expect(description.wave.requests.every((request) => request.packet_id && request.dispatch.args.output_format === 'json')).toBe(true)
  writeDescriptionDrafts(description)

  result = runStage(runDir, 'test_plan')
  expect(result.status).toBe(0)
  expect(result.stdout).toMatch(/SPAWN_MANIFEST:/)
  const wave = readWave(runDir)
  expect(wave.requests.length).toBeGreaterThan(0)
  for (const request of wave.requests) {
    expect(request.dispatch.args.output_format).toBe('markdown')
    const path = request.dispatch.args.output_file
    const text = readFileSync(path, 'utf8')
    writeFileSync(path, text.replace(/(\*\*Setup:\*\*\n)1\. \[ \] .*/g, '$11. [ ] Filled by test'))
  }

  result = runStage(runDir, 'test_plan')
  expect(result.status).toBe(0)
  expect(result.stdout).not.toMatch(/SPAWN_MANIFEST:/)
  const descriptor = JSON.parse(readFileSync(join(runDir, 'test_progress/manifest.json'), 'utf8'))
  expect(descriptor.checkpoint_presentation.format).toBe('prose-v1')
}
