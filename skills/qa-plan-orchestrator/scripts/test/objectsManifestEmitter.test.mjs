import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { emitObjectsManifest } from '../lib/objectsManifestEmitter.mjs'
import { OrchestratorSpawnSignal } from '../lib/spawnAgents.mjs'

let tmp
beforeEach(() => { tmp = mkdtempSync(join(tmpdir(), 'objmanifest-')) })
afterEach(() => { rmSync(tmp, { recursive: true, force: true }) })

const FORM_A_PLAN = `## Pre-Requisites\n\n### Test Reports\n| Fixture Name | Shape Description | Purpose |\n| --- | --- | --- |\n| RPT_X | grid | baseline |\n`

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

// Regression: a Form A plan must dispatch the qa-dep-classifier agent through the
// orchestrator spawn protocol — it must NOT silently skip (the historical bug where
// the default classifier shelled out to a missing skills/qa-dep-classifier/scripts/run.sh
// and returned { written: false } so objects_to_create.json was never produced).
describe('emitObjectsManifest — default qa-dep-classifier dispatch', () => {
  let prevBridge
  beforeEach(() => { prevBridge = process.env.SPAWN_BRIDGE })
  afterEach(() => {
    if (prevBridge === undefined) delete process.env.SPAWN_BRIDGE
    else process.env.SPAWN_BRIDGE = prevBridge
  })

  it('Form A plan emits a qa-dep-classifier spawn manifest and throws (no silent skip) under the orchestrator bridge', async () => {
    process.env.SPAWN_BRIDGE = 'orchestrator'
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    writeFileSync(planPath, FORM_A_PLAN)

    // No classifyFn → exercises the real default path. The orchestrator bridge must
    // short-circuit by throwing OrchestratorSpawnSignal so the outer loop dispatches
    // the agent — not return { written: false } and drop the manifest.
    await expect(emitObjectsManifest({ planPath, outputPath, featureId: 'X-1' }))
      .rejects.toBeInstanceOf(OrchestratorSpawnSignal)

    const manifestPath = join(tmp, '.orch-phase7-qa-dep-classifier-manifest.json')
    expect(existsSync(manifestPath)).toBe(true)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.requests[0].openclaw.agentName).toBe('qa-dep-classifier')
    expect(manifest.requests[0].openclaw.args.output_file).toMatch(/objects_classifier_output\.md$/)
    expect(manifest.requests[0].openclaw.args.task).toMatch(/objects_to_create\.json/)
    // objects_to_create.json itself is written by the dispatched agent, not yet.
    expect(existsSync(outputPath)).toBe(false)
  })

  it('is idempotent on resume — returns written:true and dispatches nothing when objects_to_create.json already exists', async () => {
    process.env.SPAWN_BRIDGE = 'orchestrator'
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    writeFileSync(planPath, FORM_A_PLAN)
    writeFileSync(outputPath, JSON.stringify({ standalone_files: [], strategy_objects: [{ name: 'RPT_X' }] }, null, 2))

    const result = await emitObjectsManifest({ planPath, outputPath, featureId: 'X-1' })
    expect(result.written).toBe(true)
    // The deliverable already exists → no spawn manifest should be produced.
    expect(existsSync(join(tmp, '.orch-phase7-qa-dep-classifier-manifest.json'))).toBe(false)
  })

  it('persists the deliverable from agent text output under a non-orchestrator bridge', async () => {
    process.env.SPAWN_BRIDGE = 'stub'
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    writeFileSync(planPath, FORM_A_PLAN)

    // Inline bridge: the agent returns JSON as text; the emitter must persist it to
    // objects_to_create.json rather than reporting a silent skip.
    const inlineJson = { standalone_files: [], strategy_objects: [{ name: 'RPT_X', created: false }] }
    const fakeClassifier = async ({ outputPath: o }) => {
      writeFileSync(o, JSON.stringify(inlineJson, null, 2))
      return { written: true }
    }
    const result = await emitObjectsManifest({ planPath, outputPath, featureId: 'X-1', classifyFn: fakeClassifier })
    expect(result.written).toBe(true)
    expect(existsSync(outputPath)).toBe(true)
    expect(JSON.parse(readFileSync(outputPath, 'utf8')).strategy_objects[0].name).toBe('RPT_X')
  })
})
