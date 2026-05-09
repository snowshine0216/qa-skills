import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { emitObjectsManifest } from '../lib/objectsManifestEmitter.mjs'

let tmp
beforeEach(() => { tmp = mkdtempSync(join(tmpdir(), 'objmanifest-')) })
afterEach(() => { rmSync(tmp, { recursive: true, force: true }) })

describe('emitObjectsManifest', () => {
  it('skips writing when plan has Form B (no fixtures required)', async () => {
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    writeFileSync(planPath, `## Pre-Requisites\n\n> No additional fixtures required — the feature exercises existing project objects.\n`)
    const result = await emitObjectsManifest({ planPath, outputPath, featureId: 'X-1' })
    expect(result.written).toBe(false)
    expect(result.reason).toMatch(/no fixtures required/i)
    expect(existsSync(outputPath)).toBe(false)
  })

  it('writes JSON when plan has Form A (fixtures present) and classifier is available', async () => {
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    writeFileSync(planPath, `## Pre-Requisites\n\n### Test Dashboards\n| Name | Shape | Purpose |\n| --- | --- | --- |\n| DSH_X | grid | t |\n`)
    const fakeClassifier = async ({ planPath: p, outputPath: o }) => {
      writeFileSync(o, JSON.stringify({ feature_id: 'X-1', dashboards: [{ name: 'DSH_X' }], personal_views: [], users: [] }, null, 2))
      return { written: true }
    }
    const result = await emitObjectsManifest({ planPath, outputPath, featureId: 'X-1', classifyFn: fakeClassifier })
    expect(result.written).toBe(true)
    expect(existsSync(outputPath)).toBe(true)
    const json = JSON.parse(readFileSync(outputPath, 'utf8'))
    expect(json.feature_id).toBe('X-1')
  })

  it('returns { written: false, reason } when classifier throws', async () => {
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    writeFileSync(planPath, `## Pre-Requisites\n\n### Test Dashboards\n| Name | Shape | Purpose |\n| --- | --- | --- |\n| DSH_X | grid | t |\n`)
    const fakeClassifier = async () => { throw new Error('boom') }
    const result = await emitObjectsManifest({ planPath, outputPath, featureId: 'X-1', classifyFn: fakeClassifier })
    expect(result.written).toBe(false)
    expect(result.reason).toMatch(/boom/)
  })

  it('returns { written: false, reason } when plan has no Pre-Requisites section at all', async () => {
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    writeFileSync(planPath, `# Feature QA Plan — X-1\n\n- EndToEnd\n    * scenario\n`)
    const result = await emitObjectsManifest({ planPath, outputPath, featureId: 'X-1' })
    expect(result.written).toBe(false)
    expect(result.reason).toMatch(/no Pre-Requisites section/i)
  })
})
