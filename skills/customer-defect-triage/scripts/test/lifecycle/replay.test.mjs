import { mkdtemp, readFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { canonicalJson } from '../../lib/canonical-json.mjs'
import { loadDefaultLifecycleDeps, replayLifecycle } from '../../lib/lifecycle/command.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const loadJson = (name) => JSON.parse(readFileSync(join(here, '..', 'fixtures', name), 'utf8'))
const FORBIDDEN_ROOTS = [
  '/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage',
  '/Users/xuyin/.qa-skills',
]

describe('end-to-end fixture replay', () => {
  it('matches crash/restart paths to uninterrupted reduction byte-for-byte', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'lifecycle-e2e-'))
    const fixture = loadJson('multi-generation-timeline.json')
    const crashMatrix = loadJson('projection-crash-matrix.json')
    const deps = await loadDefaultLifecycleDeps()
    const result = await replayLifecycle({ fixture, crashMatrix, outputDir, deps })
    const uninterrupted = result.projections.uninterrupted
    const names = crashMatrix.cases.map((item) => item.name)

    expect(result.replayMismatchCount).toBe(0)
    expect(result.sharedWriterViolationCount).toBe(0)
    expect(result.staleFencePublishCount).toBe(0)
    expect(uninterrupted).toBeTruthy()
    expect(names.every((name) => canonicalJson(result.projections[name]) === canonicalJson(uninterrupted))).toBe(true)
    expect(Array.isArray(result.segmentHighWaterMarks) && result.segmentHighWaterMarks.length > 0).toBe(true)
    expect(result.projectionGeneration).toBeTruthy()
    expect(result.generationCount).toBeGreaterThan(0)
    expect(FORBIDDEN_ROOTS.every((root) => !outputDir.startsWith(root))).toBe(true)

    const persisted = JSON.parse(await readFile(join(outputDir, 'result.json'), 'utf8'))
    expect(persisted.replayMismatchCount).toBe(0)
  })
})
