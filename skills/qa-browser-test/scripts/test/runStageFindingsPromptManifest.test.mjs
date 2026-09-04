import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { defaultTask } from '../lib/run-context/workflowState.mjs'
import { defaultRun } from '../lib/run-context/runIdentity.mjs'
import { runObjectCreation } from '../lib/object-provisioning/objectCreationStage.mjs'
import { sessionIoStubs } from './helpers/objectCreationSessionIo.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/pipeline/runStage.mjs')

const MINIMAL_TEST_PROGRESS = `# Test Progress — FP-1

## Scenarios

### scenario-01 — Alpha (P1)
**Status:** ✅ Pass
**Steps:**
1. [x] Step one

**Expected:** pass.

### scenario-02 — Beta (P1)
**Status:** ⏳ Pending
**Steps:**
1. [ ] Step one

**Expected:** pending.
`

function setupStage6(runDir, runId = 'FP-1', { metaFindings = 0, nothing_durable = false } = {}) {
  const t = defaultTask(runId, '/plan.md', null, {})
  for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval', 'object_creation']) {
    t.stages[k].status = 'completed'
  }
  t.scenarios = [
    { id: 'scenario-01', title: 'Alpha', priority: 'P1', status: 'pass', steps_total: 1, steps_pass: 1, steps: [{ action: 'x' }] },
    { id: 'scenario-02', title: 'Beta', priority: 'P1', status: 'pending', steps_total: 1, steps_pass: 0, steps: [{ action: 'y' }] },
  ]
  writeFileSync(join(runDir, 'task.json'), JSON.stringify(t))
  writeFileSync(join(runDir, 'run.json'),
    JSON.stringify({ ...defaultRun(runId), strategy_test_run_dir: '/tmp/no-strategy' }))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'),
    JSON.stringify({ envs: {}, project: runId, headless: true }))
  writeFileSync(join(runDir, 'test_progress.md'), MINIMAL_TEST_PROGRESS)
  writeFileSync(join(runDir, 'objects_to_create.json'),
    JSON.stringify({ standalone_files: [], strategy_objects: [] }))
  // Per-unit rework layout: scenario results and meta live under scenarios/<id>/
  mkdirSync(join(runDir, 'scenarios', 'scenario-01'), { recursive: true })
  writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'result.json'),
    JSON.stringify({ scenario_id: 'scenario-01', status: 'pass', steps_total: 1, steps_pass: 1 }))
  writeFileSync(join(runDir, 'scenarios', 'scenario-01', 'meta.json'),
    JSON.stringify({ scenario_id: 'scenario-01', findings_captured: metaFindings, nothing_durable }))
}

describe('Stage 6 findings prompt manifest', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'fpm-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  
  it('emits a findings_prompt manifest after consuming a zero-finding scenario when prompt env is on', { timeout: 45000 }, () => {
    setupStage6(runDir, 'FP-1', { metaFindings: 0 })
    const r = spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'FP-1', QA_BROWSER_PROMPT_ON_MISSING_FINDINGS: '1' },
      encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(r.stdout).toMatch(/SPAWN_MANIFEST/)
    const manifestPath = r.stdout.match(/SPAWN_MANIFEST: (.+)/)[1].trim()
    expect(manifestPath).toContain('spawn_manifest_findings_prompt_scenario-01.json')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.type).toBe('findings_prompt')
    expect(manifest.scope).toBe('scenario')
    expect(manifest.scenario_id).toBe('scenario-01')
    expect(manifest.findings_count).toBe(0)
    expect(manifest.result_path).toContain('scenarios/scenario-01/result.json')
  })

  it('does not emit a manifest when QA_BROWSER_PROMPT_ON_MISSING_FINDINGS is not set to 1', { timeout: 45000 }, () => {
    setupStage6(runDir, 'FP-1', { metaFindings: 0 })
    spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'FP-1' },
      encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(existsSync(join(runDir, 'spawn_manifest_findings_prompt_scenario-01.json'))).toBe(false)
  })

  it('does not emit a manifest when nothing_durable is true', { timeout: 45000 }, () => {
    setupStage6(runDir, 'FP-1', { metaFindings: 0, nothing_durable: true })
    spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'FP-1', QA_BROWSER_PROMPT_ON_MISSING_FINDINGS: '1' },
      encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(existsSync(join(runDir, 'spawn_manifest_findings_prompt_scenario-01.json'))).toBe(false)
  })

  it('does not emit a manifest when findings_captured > 0', { timeout: 45000 }, () => {
    setupStage6(runDir, 'FP-1', { metaFindings: 3 })
    spawnResilient(process.execPath, [RUNSTAGE, 'execution', runDir], {
      env: { ...process.env, RUN_ID: 'FP-1', QA_BROWSER_PROMPT_ON_MISSING_FINDINGS: '1' },
      encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(existsSync(join(runDir, 'spawn_manifest_findings_prompt_scenario-01.json'))).toBe(false)
  })
})

describe('Stage 5 findings prompt manifest', () => {
  let runDir5
  beforeEach(() => { runDir5 = mkdtempSync(join(tmpdir(), 'fpm5-')) })
  afterEach(() => { rmSync(runDir5, { recursive: true, force: true }) })

  function setupStage5(items) {
    const t = defaultTask('S5-1', '/p.md', null, {})
    for (const k of ['init', 'dependency_classification', 'profile_collection', 'test_plan', 'review', 'user_plan_approval']) {
      t.stages[k].status = 'completed'
    }
    writeFileSync(join(runDir5, 'task.json'), JSON.stringify(t))
    writeFileSync(join(runDir5, 'run.json'), JSON.stringify({ ...defaultRun('S5-1'), strategy_test_run_dir: '/tmp/no' }))
    writeFileSync(join(runDir5, 'objects_to_create.json'), JSON.stringify({
      standalone_files: [],
      strategy_objects: items.map((it) => ({ name: it.name, object_type: 'dashboard', creation_steps: '', scenarios: [], created: true, env_info: {} })),
    }))
    for (const it of items) {
      writeFileSync(join(runDir5, `object_meta_${it.name}.json`),
        JSON.stringify({ object_name: it.name, findings_captured: it.findings, nothing_durable: it.nothing_durable ?? false, object_result_path: `/runs/${it.name}.json` }))
    }
    return {
      task: { ...t },
      run: { ...defaultRun('S5-1'), strategy_test_run_dir: '/tmp/no' },
    }
  }

  it('emits stage_5_objects manifest when at least one object_meta has findings_captured: 0', async () => {
    const state = setupStage5([
      { name: 'Foo', findings: 0 },
      { name: 'Bar', findings: 2 },
    ])
    process.env.QA_BROWSER_PROMPT_ON_MISSING_FINDINGS = '1'
    let manifestPath
    try {
      await runObjectCreation(state, { runDir: runDir5, ...sessionIoStubs() })
    } catch (e) {
      if (e?.type === 'SpawnSignal') manifestPath = e.manifestPath
      else throw e
    } finally {
      delete process.env.QA_BROWSER_PROMPT_ON_MISSING_FINDINGS
    }
    expect(manifestPath).toContain('spawn_manifest_findings_prompt_objects.json')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.type).toBe('findings_prompt')
    expect(manifest.scope).toBe('stage_5_objects')
    expect(manifest.items.map(i => i.object_name)).toContain('Foo')
    expect(manifest.items.map(i => i.object_name)).not.toContain('Bar')
  })

  it('does not emit when all object_meta entries have non-zero findings', async () => {
    const state = setupStage5([{ name: 'Foo', findings: 1 }, { name: 'Bar', findings: 2 }])
    process.env.QA_BROWSER_PROMPT_ON_MISSING_FINDINGS = '1'
    try {
      await runObjectCreation(state, { runDir: runDir5, ...sessionIoStubs() })
    } catch (e) {
      if (e?.type !== 'SpawnSignal') throw e
    } finally {
      delete process.env.QA_BROWSER_PROMPT_ON_MISSING_FINDINGS
    }
    expect(existsSync(join(runDir5, 'spawn_manifest_findings_prompt_objects.json'))).toBe(false)
  })

  it('does not emit when QA_BROWSER_PROMPT_ON_MISSING_FINDINGS is not set to 1', async () => {
    const state = setupStage5([{ name: 'Foo', findings: 0 }])
    // env var NOT set
    try { await runObjectCreation(state, { runDir: runDir5, ...sessionIoStubs() }) } catch (e) { if (e?.type !== 'SpawnSignal') throw e }
    expect(existsSync(join(runDir5, 'spawn_manifest_findings_prompt_objects.json'))).toBe(false)
  })

  it('skips entries with nothing_durable: true', async () => {
    const state = setupStage5([
      { name: 'Foo', findings: 0, nothing_durable: true },
      { name: 'Bar', findings: 0 },
    ])
    process.env.QA_BROWSER_PROMPT_ON_MISSING_FINDINGS = '1'
    let manifestPath
    try {
      await runObjectCreation(state, { runDir: runDir5, ...sessionIoStubs() })
    } catch (e) {
      if (e?.type === 'SpawnSignal') manifestPath = e.manifestPath
      else throw e
    } finally {
      delete process.env.QA_BROWSER_PROMPT_ON_MISSING_FINDINGS
    }
    if (!manifestPath) throw new Error('Expected SpawnSignal but got none')
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(manifest.items.map(i => i.object_name)).toEqual(['Bar'])
    expect(manifest.items.map(i => i.object_name)).not.toContain('Foo')
  })
})
