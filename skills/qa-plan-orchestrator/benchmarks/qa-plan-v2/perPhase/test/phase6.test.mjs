import { describe, it, expect } from 'vitest'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { evaluate } from '../phase6.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const FIXTURE_RUN_DIR = resolve(__dirname, '..', '..', 'fixtures', 'BCIN-7289', 'expected')

describe('perPhase/phase6 — quality refactor', () => {
  it('runs the four production validators against the BCIN-7289 expected draft', async () => {
    const result = await evaluate({
      runDir: FIXTURE_RUN_DIR,
      featureId: 'BCIN-7289',
      task: { feature_classification: 'user_facing' },
      run: {},
    })
    expect(result.missing).toBe(false)
    expect(result.validators.find((v) => v.name === 'xmind_hierarchy')).toBeTruthy()
    expect(result.validators.find((v) => v.name === 'executable_steps')).toBeTruthy()
    expect(result.validators.find((v) => v.name === 'final_layering')).toBeTruthy()
    expect(result.validators.find((v) => v.name === 'e2e_minimum')).toBeTruthy()
    expect(result.artifact_paths.some((p) => p.includes('qa_plan_phase6_r1.md'))).toBe(true)
  })

  it('reports missing when no phase6 draft exists', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'phase6-empty-'))
    mkdirSync(join(tmp, 'drafts'), { recursive: true })
    const result = await evaluate({ runDir: tmp, featureId: 'X-1', task: {}, run: {} })
    expect(result.missing).toBe(true)
  })
})
