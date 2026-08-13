import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, utimesSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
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
    expect(result.fixturesRequired).toBe(false)
    expect(result.dependencyClassification).toBe('not_requested')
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
    expect(result.fixturesRequired).toBeNull()
    expect(result.dependencyClassification).toBe('not_requested')
  })
})

// Regression: a Form A plan must dispatch the qa-dep-classifier agent through the
// orchestrator spawn protocol — it must NOT silently skip (the historical bug where
// the default classifier shelled out to a missing skills/qa-dep-classifier/scripts/run.sh
// and returned { written: false } so objects_to_create.json was never produced).
describe('emitObjectsManifest — default qa-dep-classifier dispatch', () => {
  it('Form B propagates the classifier spawn signal when dependency classification is requested', async () => {
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    writeFileSync(planPath, '## Pre-Requisites\n\nNo additional fixtures required.\n')

    await expect(emitObjectsManifest({
      planPath,
      outputPath,
      featureId: 'X-1',
      classifyDependencies: true,
    })).rejects.toBeInstanceOf(OrchestratorSpawnSignal)

    expect(existsSync(join(tmp, '.staging', 'objects-to-create', '.orch-phase7-qa-dep-classifier-manifest.json'))).toBe(true)
  })

  it('Form A plan emits a qa-dep-classifier spawn manifest and throws (no silent skip)', async () => {
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    writeFileSync(planPath, FORM_A_PLAN)

    // No classifyFn → exercises the real default path. The orchestrator bridge must
    // short-circuit by throwing OrchestratorSpawnSignal so the outer loop dispatches
    // the agent — not return { written: false } and drop the manifest.
    await expect(emitObjectsManifest({ planPath, outputPath, featureId: 'X-1' }))
      .rejects.toBeInstanceOf(OrchestratorSpawnSignal)

    const manifestPath = join(tmp, '.staging', 'objects-to-create', '.orch-phase7-qa-dep-classifier-manifest.json')
    expect(existsSync(manifestPath)).toBe(true)
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.requests[0].dispatch.agentName).toBe('qa-dep-classifier')
    expect(manifest.requests[0].dispatch.args.output_file).toMatch(/\.staging\/objects-to-create\/classifier-output\.json$/)
    expect(manifest.requests[0].dispatch.args.task).toMatch(/\.staging\/objects-to-create\/classifier-output\.json/)
    // The dispatched agent writes staging only; the emitter promotes it on resume.
    expect(existsSync(outputPath)).toBe(false)
  })

  it('promotes staged-only classifier output into the root manifest and emitter response log on resume', async () => {
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    const stagedPath = join(tmp, '.staging', 'objects-to-create', 'classifier-output.json')
    writeFileSync(planPath, FORM_A_PLAN)
    mkdirSync(join(tmp, '.staging', 'objects-to-create'), { recursive: true })
    writeFileSync(stagedPath, JSON.stringify({
      standalone_files: [],
      strategy_objects: [{ name: 'RPT_X', kind: 'strategy_object', created: false }],
    }))

    const result = await emitObjectsManifest({ planPath, outputPath, featureId: 'X-1' })

    expect(result).toEqual({
      written: true,
      fixturesRequired: true,
      dependencyClassification: 'available',
    })
    expect(JSON.parse(readFileSync(outputPath, 'utf8')).strategy_objects[0].name).toBe('RPT_X')
    expect(readFileSync(join(tmp, 'objects_classifier_output.md'), 'utf8')).toContain('RPT_X')
    expect(existsSync(join(tmp, '.staging', 'objects-to-create', '.orch-phase7-qa-dep-classifier-manifest.json'))).toBe(false)
  })

  it('is idempotent on resume — returns written:true and dispatches nothing when objects_to_create.json already exists', async () => {
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    writeFileSync(planPath, FORM_A_PLAN)
    writeFileSync(outputPath, JSON.stringify({ standalone_files: [], strategy_objects: [{ name: 'RPT_X' }] }, null, 2))

    const result = await emitObjectsManifest({ planPath, outputPath, featureId: 'X-1' })
    expect(result.written).toBe(true)
    // The deliverable already exists → no spawn manifest should be produced.
    expect(existsSync(join(tmp, '.orch-phase7-qa-dep-classifier-manifest.json'))).toBe(false)
  })

  // P1-1: a REFUSED phase-7 promotion followed by a retry with a REVISED plan must not
  // reuse the stale manifest from the earlier revision — the manifest's mtime is older
  // than the (touched/rewritten) plan's mtime, so the guard must fall through to a
  // fresh classification dispatch rather than short-circuiting on existsSync alone.
  it('regenerates (does not reuse) a stale manifest older than a revised plan', async () => {
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')

    writeFileSync(planPath, FORM_A_PLAN)
    writeFileSync(outputPath, JSON.stringify({ standalone_files: [], strategy_objects: [{ name: 'OLD_FIXTURE' }] }, null, 2))
    // Manifest older than the plan it was generated from.
    const past = new Date(Date.now() - 60_000)
    utimesSync(outputPath, past, past)
    // Revise the plan (different fixture, newer mtime than the manifest).
    writeFileSync(planPath, FORM_A_PLAN.replace('RPT_X', 'RPT_REVISED'))

    // A stale-manifest regeneration must dispatch the classifier again (throwing
    // OrchestratorSpawnSignal), not silently return written:true reusing OLD_FIXTURE.
    await expect(emitObjectsManifest({ planPath, outputPath, featureId: 'X-1' }))
      .rejects.toBeInstanceOf(OrchestratorSpawnSignal)

    const manifestPath = join(tmp, '.staging', 'objects-to-create', '.orch-phase7-qa-dep-classifier-manifest.json')
    expect(existsSync(manifestPath)).toBe(true)
    expect(JSON.parse(readFileSync(manifestPath, 'utf8')).requests[0].dispatch.agentName).toBe('qa-dep-classifier')
    // The stale manifest is cleared before dispatch — the agent (not this call) produces
    // the fresh deliverable on resume, so OLD_FIXTURE must not still be sitting there.
    expect(existsSync(outputPath)).toBe(false)
  })

  it('still reuses the manifest when it is newer than (or equal to) the plan (legitimate resume)', async () => {
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')

    const past = new Date(Date.now() - 60_000)
    writeFileSync(planPath, FORM_A_PLAN)
    utimesSync(planPath, past, past)
    writeFileSync(outputPath, JSON.stringify({ standalone_files: [], strategy_objects: [{ name: 'RPT_X' }] }, null, 2))
    // Manifest mtime defaults to "now" — newer than the plan's backdated mtime.

    const result = await emitObjectsManifest({ planPath, outputPath, featureId: 'X-1' })
    expect(result.written).toBe(true)
    expect(existsSync(join(tmp, '.staging', 'objects-to-create', '.orch-phase7-qa-dep-classifier-manifest.json'))).toBe(false)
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

  it('rejects invalid staged classifier output instead of atomically promoting it to the root manifest', async () => {
    // The subagent ran and wrote garbage. Resume must refuse to promote it —
    // objects_to_create.json is what phase 7 hands downstream, so a malformed
    // manifest there is worse than none. (This case used to inject the bad
    // output by pointing a dispatch-mode selector at a stub binary; the
    // selector is gone, so the bad output is staged directly.)
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    const stagedPath = join(tmp, '.staging', 'objects-to-create', 'classifier-output.json')
    writeFileSync(planPath, FORM_A_PLAN)
    mkdirSync(join(tmp, '.staging', 'objects-to-create'), { recursive: true })
    writeFileSync(stagedPath, JSON.stringify({ unexpected: true }))

    const result = await emitObjectsManifest({ planPath, outputPath, featureId: 'X-1' })

    expect(result.written).toBe(false)
    expect(result.reason).toMatch(/valid objects manifest/i)
    expect(existsSync(outputPath)).toBe(false)
  })
})

// Task 5 Step 4: physical-fixture normalization + typed prerequisite kinds at
// the manifest boundary, and Step 3: the classifier consumes Phase 0's
// retrieved strategy-knowledge context.
import { buildDepClassifierPrompt } from '../lib/objectsManifestEmitter.mjs'

describe('emitObjectsManifest — manifest normalization (Task 5)', () => {
  const ALIASED_MANIFEST = {
    standalone_files: [],
    strategy_objects: [
      { name: 'Flat structure', kind: 'strategy_object', physical_base: 'RPT_ColMetricFlat', created: false },
      { name: 'Column-axis metric report', kind: 'strategy_object', physical_base: 'RPT_ColMetricFlat', created: false },
      { name: 'USR_Owner', object_type: 'user', created: false },
    ],
  }

  it('normalizes an agent-written manifest on the orchestrator resume path', async () => {
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    writeFileSync(planPath, FORM_A_PLAN)
    writeFileSync(outputPath, JSON.stringify(ALIASED_MANIFEST, null, 2))

    const result = await emitObjectsManifest({ planPath, outputPath, featureId: 'X-1' })
    expect(result.written).toBe(true)
    const json = JSON.parse(readFileSync(outputPath, 'utf8'))
    expect(json.strategy_objects.map((o) => o.name)).toEqual(['RPT_ColMetricFlat'])
    expect(json.strategy_objects[0].aliases.sort()).toEqual(['Column-axis metric report', 'Flat structure'])
    expect(json.environment_prerequisites.map((o) => o.name)).toEqual(['USR_Owner'])
    expect(json.environment_prerequisites[0].kind).toBe('account')
  })

  it('normalizes the inline classifier path too', async () => {
    process.env.SPAWN_BRIDGE = 'stub'
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    writeFileSync(planPath, FORM_A_PLAN)
    const fakeClassifier = async ({ outputPath: o }) => {
      writeFileSync(o, JSON.stringify(ALIASED_MANIFEST, null, 2))
      return { written: true }
    }
    const result = await emitObjectsManifest({ planPath, outputPath, featureId: 'X-1', classifyFn: fakeClassifier })
    expect(result.written).toBe(true)
    const json = JSON.parse(readFileSync(outputPath, 'utf8'))
    expect(json.strategy_objects).toHaveLength(1)
    expect(json.environment_prerequisites).toHaveLength(1)
  })

  it('leaves a malformed manifest untouched for downstream validators', async () => {
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    writeFileSync(planPath, FORM_A_PLAN)
    writeFileSync(outputPath, 'NOT JSON {')
    const result = await emitObjectsManifest({ planPath, outputPath, featureId: 'X-1' })
    expect(result.written).toBe(true)
    expect(readFileSync(outputPath, 'utf8')).toBe('NOT JSON {')
  })

  it('reports failed dependency classification when opt-in output is malformed', async () => {
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    writeFileSync(planPath, '## Pre-Requisites\n\nNo additional fixtures required.\n')
    const classifyFn = async () => {
      writeFileSync(outputPath, 'NOT JSON {')
      return { written: true }
    }

    const result = await emitObjectsManifest({
      planPath,
      outputPath,
      featureId: 'X-1',
      classifyFn,
      classifyDependencies: true,
    })

    expect(result.written).toBe(false)
    expect(result.dependencyClassification).toBe('failed')
    expect(existsSync(outputPath)).toBe(false)
  })

  it('bounds the default malformed-output redispatch to one persisted retry', async () => {
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    const feedbackPath = join(tmp, '.staging', 'objects-to-create', 'classifier-validation-feedback.md')
    writeFileSync(planPath, '## Pre-Requisites\n\nNo additional fixtures required.\n')
    writeFileSync(outputPath, 'NOT JSON {')

    await expect(emitObjectsManifest({
      planPath, outputPath, featureId: 'X-1', classifyDependencies: true,
    })).rejects.toBeInstanceOf(OrchestratorSpawnSignal)
    expect(existsSync(outputPath)).toBe(false)
    expect(existsSync(feedbackPath)).toBe(true)

    writeFileSync(outputPath, 'STILL NOT JSON {')
    const result = await emitObjectsManifest({
      planPath, outputPath, featureId: 'X-1', classifyDependencies: true,
    })
    expect(result).toMatchObject({ written: false, dependencyClassification: 'failed' })
    expect(existsSync(outputPath)).toBe(false)
  })

  it('bounds malformed staged classifier output to one production-path retry', async () => {
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    const stagingDir = join(tmp, '.staging', 'objects-to-create')
    const stagedPath = join(stagingDir, 'classifier-output.json')
    const feedbackPath = join(stagingDir, 'classifier-validation-feedback.md')
    writeFileSync(planPath, '## Pre-Requisites\n\nNo additional fixtures required.\n')
    mkdirSync(stagingDir, { recursive: true })
    writeFileSync(stagedPath, 'NOT JSON {')

    await expect(emitObjectsManifest({
      planPath, outputPath, featureId: 'X-1', classifyDependencies: true,
    })).rejects.toBeInstanceOf(OrchestratorSpawnSignal)
    expect(existsSync(feedbackPath)).toBe(true)
    expect(existsSync(stagedPath)).toBe(false)

    writeFileSync(stagedPath, 'STILL NOT JSON {')
    const retryResult = await emitObjectsManifest({
      planPath, outputPath, featureId: 'X-1', classifyDependencies: true,
    })
    expect(retryResult).toMatchObject({ written: false, dependencyClassification: 'failed' })
    expect(retryResult.reason).toMatch(/missing or malformed/i)
    expect(existsSync(stagedPath)).toBe(false)

    const laterResume = await emitObjectsManifest({
      planPath, outputPath, featureId: 'X-1', classifyDependencies: true,
    })
    expect(laterResume).toMatchObject({ written: false, dependencyClassification: 'failed' })
    expect(laterResume.reason).toMatch(/retry already consumed/i)
  })

  it('reports failed dependency classification when opt-in output has an invalid aggregate shape', async () => {
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    writeFileSync(planPath, '## Pre-Requisites\n\nNo additional fixtures required.\n')
    const classifyFn = async () => {
      writeFileSync(outputPath, JSON.stringify({
        environment_prerequisites: [{ name: 'AUTH_Editor', kind: 'account' }],
        scenario_dependencies: [{
          scenario: 'Edit subscription', status: 'bound',
          prerequisites: [{ name: 'AUTH_Editor', kind: 'account' }],
        }],
      }))
      return { written: true }
    }

    const result = await emitObjectsManifest({
      planPath,
      outputPath,
      featureId: 'X-1',
      classifyFn,
      classifyDependencies: true,
    })

    expect(result.written).toBe(false)
    expect(result.dependencyClassification).toBe('failed')
  })

  it('rejects dependency rows that do not preserve exact authored scenario titles', async () => {
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    writeFileSync(planPath, `## Pre-Requisites\n\nNo additional fixtures required.\n\n- Core Functional Flows\n    - Save\n        * <P1> [AC1] Save Snapshot\n            - Applies to: Library-SubscriptionEditor/authoring\n                - Save Snapshot\n                    - Snapshot persists\n`)
    const classifyFn = async () => {
      writeFileSync(outputPath, JSON.stringify({
        standalone_files: [], strategy_objects: [], environment_prerequisites: [],
        scenario_dependencies: [{ scenario: 'Save Snapshot', status: 'none_required', prerequisites: [] }],
      }))
      return { written: true }
    }

    const result = await emitObjectsManifest({
      planPath, outputPath, featureId: 'X-1', classifyFn, classifyDependencies: true,
    })

    expect(result.written).toBe(false)
    expect(result.reason).toMatch(/exactly one disposition|exact executable scenario title/i)
    expect(existsSync(outputPath)).toBe(false)
  })

  it('rejects an unresolved P0/P1 dependency before contract construction', async () => {
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    writeFileSync(planPath, `## Pre-Requisites\n\nNo additional fixtures required.\n\n- Core Functional Flows\n    - Save\n        * <P0> Save Snapshot\n            - Applies to: Library-SubscriptionEditor/authoring\n                - Save Snapshot\n                    - Snapshot persists\n`)
    const classifyFn = async () => {
      writeFileSync(outputPath, JSON.stringify({
        standalone_files: [], strategy_objects: [], environment_prerequisites: [],
        scenario_dependencies: [{ scenario: 'Save Snapshot', status: 'unbound', prerequisites: [] }],
      }))
      return { written: true }
    }

    const result = await emitObjectsManifest({
      planPath, outputPath, featureId: 'X-1', classifyFn, classifyDependencies: true,
    })

    expect(result.written).toBe(false)
    expect(result.reason).toMatch(/P0 may not remain unbound/)
    expect(existsSync(outputPath)).toBe(false)
  })

  // P1-2: normalizeManifestFile must not silently swallow read/normalize/write
  // failures — only a genuine JSON.parse failure (malformed manifest, owned by
  // downstream validators) stays silent. Real I/O failures surface via console.warn
  // and remain non-fatal (emitObjectsManifest still reports written:true — the
  // classifier's own deliverable did land, only the normalize step failed).
  it('warns (does not throw) when the manifest cannot be read at the normalize step', async () => {
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    writeFileSync(planPath, FORM_A_PLAN)
    // A directory at outputPath makes readFile(outputPath, 'utf8') throw EISDIR —
    // simulating a normalize-step read failure distinct from malformed JSON.
    mkdirSync(outputPath)
    const fakeClassifier = async () => ({ written: true })
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const result = await emitObjectsManifest({ planPath, outputPath, featureId: 'X-1', classifyFn: fakeClassifier })

    expect(result.written).toBe(true)
    expect(warnSpy).toHaveBeenCalledTimes(1)
    const [message] = warnSpy.mock.calls[0]
    expect(message).toContain(outputPath)
    expect(message).toMatch(/EISDIR|directory/i)
    warnSpy.mockRestore()
  })
})

describe('buildDepClassifierPrompt — typed kinds, physical_base, and knowledge context (Task 5)', () => {
  const promptArgs = { planPath: '/p/plan.md', outputPath: '/p/objects_to_create.json', featureId: 'X-1' }

  it('teaches typed kinds, physical_base, and verified-authorability route binding', () => {
    const prompt = buildDepClassifierPrompt(promptArgs)
    expect(prompt).toContain('environment_prerequisites')
    expect(prompt).toMatch(/NEVER in `strategy_objects`/)
    expect(prompt).toContain('physical_base')
    expect(prompt).toMatch(/authorability is verified/i)
    expect(prompt).toMatch(/feasibility: "unverified"/)
    // accounts/users are no longer described as strategy objects
    expect(prompt).not.toMatch(/`strategy_objects`.*users/)
  })

  it('names the Phase-0 strategy-knowledge context when provided', () => {
    const prompt = buildDepClassifierPrompt({ ...promptArgs, knowledgeContextPath: '/run/context/wiki_knowledge_X-1.md' })
    expect(prompt).toContain('/run/context/wiki_knowledge_X-1.md')
    expect(prompt).toMatch(/non-fatal/i)
  })

  it('omits the knowledge line when no context path is given', () => {
    expect(buildDepClassifierPrompt(promptArgs)).not.toMatch(/strategy-knowledge context/i)
  })

  it('keeps the prompt and both role docs on the staged-only classifier handoff', () => {
    const stagedPath = '/run/.staging/objects-to-create/classifier-output.json'
    const prompt = buildDepClassifierPrompt({ ...promptArgs, outputPath: stagedPath })
    const repoRoot = resolve(import.meta.dirname, '../../../..')
    const roleDocs = [
      readFileSync(join(repoRoot, '.claude', 'agents', 'qa-dep-classifier.agent.md'), 'utf8'),
      readFileSync(join(repoRoot, '.github', 'agents', 'qa-dep-classifier.agent.md'), 'utf8'),
    ]

    expect(prompt).toContain(stagedPath)
    expect(prompt).not.toContain('/p/objects_to_create.json')
    for (const roleDoc of roleDocs) {
      expect(roleDoc).toContain('<runDir>/.staging/objects-to-create/classifier-output.json')
      expect(roleDoc).toMatch(/emitter[\s\S]*atomically[\s\S]*run-root[\s\S]*objects_to_create\.json/i)
    }
  })
})

describe('emitObjectsManifest — dispatch carries the Phase-0 knowledge context (Task 5)', () => {
  it('includes the wiki_knowledge context path in the dispatched task when present', async () => {
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    writeFileSync(planPath, FORM_A_PLAN)
    mkdirSync(join(tmp, 'context'), { recursive: true })
    writeFileSync(join(tmp, 'context', 'wiki_knowledge_X-1.md'), '# Retrieved knowledge\n')

    await expect(emitObjectsManifest({ planPath, outputPath, featureId: 'X-1' }))
      .rejects.toBeInstanceOf(OrchestratorSpawnSignal)
    const manifest = JSON.parse(readFileSync(join(tmp, '.staging', 'objects-to-create', '.orch-phase7-qa-dep-classifier-manifest.json'), 'utf8'))
    expect(manifest.requests[0].dispatch.args.task).toContain('wiki_knowledge_X-1.md')
  })
})

// BCIN-8194 backtest fix 3 — the phase-7 objects-manifest LIVELOCK.
//
// At the finalization-companion step the plan handed to emitObjectsManifest is
// qa_plan_final.md (final/phase7PlanPromotion.mjs), which THIS SAME PASS just
// rewrote — and normalizeManifestFile rewrites the manifest just before it. So
// the manifest is older than the plan by construction, isManifestStale is true
// on every pass, the manifest is deleted, and the classifier re-dispatches
// forever. Reproduced on three consecutive passes in the backtest.
//
// The staleness question the guard actually wants to ask is "was the manifest
// generated from an older revision of the PLAN CONTENT?" — so it must compare
// against the phase's own INPUT draft, which the finalization pass does not
// rewrite, not against the output it just wrote.
describe('emitObjectsManifest — staleness baselines on the phase input, not the just-rewritten plan (BCIN-8194)', () => {
  it('reuses the manifest when only the just-rewritten final plan is newer (no livelock)', async () => {
    const sourcePath = join(tmp, 'qa_plan_phase6_r1.md')
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')

    const past = new Date(Date.now() - 60_000)
    writeFileSync(sourcePath, FORM_A_PLAN)
    utimesSync(sourcePath, past, past)
    writeFileSync(outputPath, JSON.stringify({ standalone_files: [], strategy_objects: [{ name: 'RPT_X' }] }, null, 2))
    const manifestWritten = new Date(Date.now() - 30_000)
    utimesSync(outputPath, manifestWritten, manifestWritten)
    // The finalization pass rewrites qa_plan_final.md LAST — newest file in the run.
    writeFileSync(planPath, FORM_A_PLAN)

    const result = await emitObjectsManifest({ planPath, outputPath, featureId: 'X-1', baselinePath: sourcePath })

    expect(result.written).toBe(true)
    expect(existsSync(outputPath), 'the manifest must survive the pass, not be deleted').toBe(true)
    expect(existsSync(join(tmp, '.staging', 'objects-to-create', '.orch-phase7-qa-dep-classifier-manifest.json'))).toBe(false)
  })

  it('still regenerates when the manifest predates the phase INPUT draft (a genuinely revised plan)', async () => {
    const sourcePath = join(tmp, 'qa_plan_phase6_r1.md')
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')

    writeFileSync(outputPath, JSON.stringify({ standalone_files: [], strategy_objects: [{ name: 'OLD_FIXTURE' }] }, null, 2))
    const past = new Date(Date.now() - 60_000)
    utimesSync(outputPath, past, past)
    // Input draft revised AFTER the manifest was generated.
    writeFileSync(sourcePath, FORM_A_PLAN.replace('RPT_X', 'RPT_REVISED'))
    writeFileSync(planPath, FORM_A_PLAN.replace('RPT_X', 'RPT_REVISED'))

    await expect(emitObjectsManifest({ planPath, outputPath, featureId: 'X-1', baselinePath: sourcePath }))
      .rejects.toBeInstanceOf(OrchestratorSpawnSignal)
    expect(existsSync(outputPath)).toBe(false)
  })

  it('also spares the STAGED classifier output from the same false-stale deletion', async () => {
    const sourcePath = join(tmp, 'qa_plan_phase6_r1.md')
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    const stagedPath = join(tmp, '.staging', 'objects-to-create', 'classifier-output.json')

    const past = new Date(Date.now() - 60_000)
    writeFileSync(sourcePath, FORM_A_PLAN)
    utimesSync(sourcePath, past, past)
    mkdirSync(join(tmp, '.staging', 'objects-to-create'), { recursive: true })
    writeFileSync(stagedPath, JSON.stringify({ standalone_files: [], strategy_objects: [{ name: 'RPT_X' }] }, null, 2))
    const staged = new Date(Date.now() - 30_000)
    utimesSync(stagedPath, staged, staged)
    writeFileSync(planPath, FORM_A_PLAN)

    // The staged copy is a valid resume artifact: it must be promoted, not deleted.
    const result = await emitObjectsManifest({ planPath, outputPath, featureId: 'X-1', baselinePath: sourcePath })

    expect(result.written).toBe(true)
    expect(JSON.parse(readFileSync(outputPath, 'utf8')).strategy_objects[0].name).toBe('RPT_X')
  })

  it('defaults the baseline to planPath when none is given (every existing caller unchanged)', async () => {
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')

    writeFileSync(outputPath, JSON.stringify({ standalone_files: [], strategy_objects: [{ name: 'OLD_FIXTURE' }] }, null, 2))
    const past = new Date(Date.now() - 60_000)
    utimesSync(outputPath, past, past)
    writeFileSync(planPath, FORM_A_PLAN)

    await expect(emitObjectsManifest({ planPath, outputPath, featureId: 'X-1' }))
      .rejects.toBeInstanceOf(OrchestratorSpawnSignal)
  })
})

// Pre-landing review (both reviewers, P1). Two ways the baselinePath seam could
// fail quietly, in a function whose whole purpose is to stop a silent loop.
describe('emitObjectsManifest — baselinePath cannot fail silently (pre-landing review)', () => {
  it('does not reuse a manifest when the baseline is missing — it regenerates rather than skipping', async () => {
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    writeFileSync(planPath, FORM_A_PLAN)
    writeFileSync(outputPath, JSON.stringify({ standalone_files: [], strategy_objects: [{ name: 'RPT_X' }] }, null, 2))

    // A baseline that does not exist must not degrade into `{written:false}` via
    // a statSync ENOENT caught by the outer handler — that skips the manifest
    // entirely and phase 7 still reports completed.
    await expect(emitObjectsManifest({
      planPath, outputPath, featureId: 'X-1', baselinePath: join(tmp, 'gone.md'),
    })).rejects.toBeInstanceOf(OrchestratorSpawnSignal)
  })

  it('treats an explicitly-falsy baselinePath as a programming error, not as "use planPath"', async () => {
    const planPath = join(tmp, 'qa_plan_final.md')
    const outputPath = join(tmp, 'objects_to_create.json')
    writeFileSync(planPath, FORM_A_PLAN)
    writeFileSync(outputPath, JSON.stringify({ standalone_files: [], strategy_objects: [{ name: 'RPT_X' }] }, null, 2))

    // `baselinePath: ''` silently falling back to planPath is how the livelock
    // comes back: planPath at the companion step is the file that pass rewrote.
    const result = await emitObjectsManifest({ planPath, outputPath, featureId: 'X-1', baselinePath: '' })
    expect(result.written).toBe(false)
    expect(result.reason).toMatch(/baselinePath/i)
  })
})
