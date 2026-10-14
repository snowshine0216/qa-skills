// skills/qa-browser-test/scripts/test/pipeline/initStageOrdering.test.mjs
// runInit does ONE thing before its `stages.init.status === 'completed'`
// short-circuit: it enforces the seed lock. That ordering is load-bearing and easy to
// lose — hoisting the short-circuit to the top of the driver reads like a tidy-up and
// silently disables seed-lock enforcement on EVERY resume. These tests are what say
// so; the comment in initStage.mjs only explains them.
//
// Both assertions below are observable ONLY through the ordering: with the guard
// after the short-circuit, the first resolves instead of rejecting and the second
// leaves a corrupt sidecar on disk. Neither is reachable from the seed-lock unit
// tests, which call enforceSeedLock directly and so cannot see where runInit puts it.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { runInit } from '../../lib/pipeline/initStage.mjs'
import { seedLockPath, seedNormalizedPath } from '../../lib/pipeline/initSeedLock.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'

const SEED = { dashboards: [{ name: 'DSH_A', purpose: 'p', creation_spec: { steps: ['s1'] } }] }
const OTHER_SEED = { dashboards: [{ name: 'DSH_B', purpose: 'p', creation_spec: { steps: ['s1'] } }] }

const completedInitState = () => ({
  task: { run_id: 'BCIN-1', stages: { init: { status: 'completed' } } },
  run: { run_id: 'BCIN-1' },
})

describe('runInit — the seed lock runs BEFORE the completed short-circuit', () => {
  let runDir, sourcePath, state
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qabt-init-order-'))
    sourcePath = join(runDir, 'seed.json')
    writeFileSync(sourcePath, JSON.stringify(SEED))
    writeFileSync(seedLockPath(runDir), JSON.stringify(OTHER_SEED))
    state = completedInitState()
  })
  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  it('rejects a swapped --objects-to-create even though init is already completed', async () => {
    await expect(runInit(state, { runDir, objectsToCreate: sourcePath }))
      .rejects.toThrow(/seed already locked for this run/)
  })

  it('rejects BEFORE any other work — no context dir, no scaffolding', async () => {
    await runInit(state, { runDir, objectsToCreate: sourcePath }).catch(() => {})
    expect(existsSync(join(runDir, 'context'))).toBe(false)
    expect(existsSync(join(runDir, 'screenshots'))).toBe(false)
    expect(existsSync(join(runDir, 'run_usage.json'))).toBe(false)
  })

  it('repairs a corrupt normalized sidecar on a completed-init resume', async () => {
    writeFileSync(seedLockPath(runDir), JSON.stringify(SEED))
    writeFileSync(seedNormalizedPath(runDir), '{ corrupt')
    await runInit(state, { runDir, objectsToCreate: sourcePath })
    expect(JSON.parse(readFileSync(seedNormalizedPath(runDir), 'utf8')).strategy_objects.map(o => o.name))
      .toEqual(['DSH_A'])
  })
})

describe('runInit — the completed short-circuit still short-circuits', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-init-shortcircuit-')) })
  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  it('returns the caller\'s state object by IDENTITY when init is completed', async () => {
    // Identity, not equality: a rebuilt-but-equal object would mean the stage ran and
    // happened to produce the same value, which is a different behavior.
    const state = completedInitState()
    expect(await runInit(state, { runDir })).toBe(state)
  })

  it('does no work at all past the guard — the run dir is untouched', async () => {
    await runInit(completedInitState(), { runDir })
    expect(existsSync(join(runDir, 'context'))).toBe(false)
    expect(existsSync(join(runDir, 'run_usage.json'))).toBe(false)
  })

  it('short-circuits even with a seed supplied, once the lock agrees', async () => {
    const sourcePath = join(runDir, 'seed.json')
    writeFileSync(sourcePath, JSON.stringify(SEED))
    writeFileSync(seedLockPath(runDir), JSON.stringify(SEED))
    const state = completedInitState()
    expect(await runInit(state, { runDir, objectsToCreate: sourcePath })).toBe(state)
    // The guard's own sidecar repair is the ONE write a completed resume may do.
    expect(existsSync(seedNormalizedPath(runDir))).toBe(true)
    expect(existsSync(join(runDir, 'context'))).toBe(false)
  })
})

describe('runInit — opt-in source authority', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qabt-init-authority-')) })
  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  it('freezes the first copied source digest and init identity in v2 preparation', async () => {
    const sourcePath = join(runDir, 'plan.md')
    const source = 'Raw capability plan\n- Category\n    - Subcategory\n        - Scenario\n            - Requires fixture capabilities: column-axis\n'
    writeFileSync(sourcePath, source)
    const task = defaultTask('run-init-authority', sourcePath, {}, {})
    const priorMode = process.env.QA_BROWSER_EXECUTION_POLICY_MODE
    process.env.QA_BROWSER_EXECUTION_POLICY_MODE = 'enforce'
    try {
      await runInit({ task, run: defaultRun(task.run_id) }, { runDir, qaPlan: sourcePath })
    } finally {
      if (priorMode === undefined) delete process.env.QA_BROWSER_EXECUTION_POLICY_MODE
      else process.env.QA_BROWSER_EXECUTION_POLICY_MODE = priorMode
    }

    expect(readFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'utf8')).toBe(source)
    expect(JSON.parse(readFileSync(join(runDir, 'context', 'execution_policy_preparation.json'), 'utf8')))
      .toEqual({ schema_version: 'qbt-execution-policy-preparation/v2', run_id: task.run_id,
        mode: 'enforce', status: 'preparing',
        source_plan_sha256: createHash('sha256').update(source).digest('hex') })
  })

  it('rejects changed opt-in source bytes left by a crash before preparation', async () => {
    const sourcePath = join(runDir, 'plan.md')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'first bytes')
    writeFileSync(sourcePath, 'changed bytes')
    const task = defaultTask('run-init-authority', sourcePath, {}, {})
    const priorMode = process.env.QA_BROWSER_EXECUTION_POLICY_MODE
    process.env.QA_BROWSER_EXECUTION_POLICY_MODE = 'observe'
    try {
      await expect(runInit({ task, run: defaultRun(task.run_id) }, { runDir, qaPlan: sourcePath }))
        .rejects.toMatchObject({ code: 'QA_PLAN_INPUT_IMMUTABLE' })
    } finally {
      if (priorMode === undefined) delete process.env.QA_BROWSER_EXECUTION_POLICY_MODE
      else process.env.QA_BROWSER_EXECUTION_POLICY_MODE = priorMode
    }
    expect(readFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'utf8')).toBe('first bytes')
    expect(existsSync(join(runDir, 'context', 'execution_policy_preparation.json'))).toBe(false)
  })

  it('reuses identical source bytes left by a crash and completes v2 preparation', async () => {
    const sourcePath = join(runDir, 'plan.md')
    const source = 'identical source bytes'
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), source)
    writeFileSync(sourcePath, source)
    const task = defaultTask('run-init-retry', sourcePath, {}, {})
    const priorMode = process.env.QA_BROWSER_EXECUTION_POLICY_MODE
    process.env.QA_BROWSER_EXECUTION_POLICY_MODE = 'observe'
    try {
      await runInit({ task, run: defaultRun(task.run_id) }, { runDir, qaPlan: sourcePath })
    } finally {
      if (priorMode === undefined) delete process.env.QA_BROWSER_EXECUTION_POLICY_MODE
      else process.env.QA_BROWSER_EXECUTION_POLICY_MODE = priorMode
    }
    expect(readFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'utf8')).toBe(source)
    expect(JSON.parse(readFileSync(join(runDir, 'context', 'execution_policy_preparation.json'), 'utf8')))
      .toMatchObject({ run_id: task.run_id, mode: 'observe',
        source_plan_sha256: createHash('sha256').update(source).digest('hex') })
  })

  it('rejects changed preparation mode before scaffold writes', async () => {
    const sourcePath = join(runDir, 'plan.md')
    const source = 'frozen source'
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(sourcePath, source)
    writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), source)
    writeFileSync(join(runDir, 'context', 'execution_policy_preparation.json'), JSON.stringify({
      schema_version: 'qbt-execution-policy-preparation/v2', run_id: 'run-init-mode',
      mode: 'enforce', status: 'preparing',
      source_plan_sha256: createHash('sha256').update(source).digest('hex'),
    }))
    const task = defaultTask('run-init-mode', sourcePath, {}, {})
    const priorMode = process.env.QA_BROWSER_EXECUTION_POLICY_MODE
    process.env.QA_BROWSER_EXECUTION_POLICY_MODE = 'observe'
    try {
      await expect(runInit({ task, run: defaultRun(task.run_id) }, { runDir, qaPlan: sourcePath }))
        .rejects.toMatchObject({ code: 'POLICY_PREPARATION_IMMUTABLE' })
    } finally {
      if (priorMode === undefined) delete process.env.QA_BROWSER_EXECUTION_POLICY_MODE
      else process.env.QA_BROWSER_EXECUTION_POLICY_MODE = priorMode
    }
    expect(existsSync(join(runDir, 'screenshots'))).toBe(false)
    expect(existsSync(join(runDir, 'run_usage.json'))).toBe(false)
  })

  it('rejects a wrong source before restoring a missing write-once plan copy', async () => {
    const sourcePath = join(runDir, 'plan.md')
    const correct = 'the originally frozen source'
    const wrong = 'different offered bytes'
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const receipt = { schema_version: 'qbt-execution-policy-preparation/v2',
      run_id: 'run-init-restore', mode: 'enforce', status: 'preparing',
      source_plan_sha256: createHash('sha256').update(correct).digest('hex') }
    const receiptPath = join(runDir, 'context', 'execution_policy_preparation.json')
    writeFileSync(receiptPath, JSON.stringify(receipt))
    writeFileSync(sourcePath, wrong)
    const task = defaultTask('run-init-restore', sourcePath, {}, {})
    const priorMode = process.env.QA_BROWSER_EXECUTION_POLICY_MODE
    process.env.QA_BROWSER_EXECUTION_POLICY_MODE = 'enforce'
    try {
      await expect(runInit({ task, run: defaultRun(task.run_id) }, { runDir, qaPlan: sourcePath }))
        .rejects.toMatchObject({ code: 'QA_PLAN_INPUT_IMMUTABLE' })
      expect(existsSync(join(runDir, 'context', 'qa_plan_input.md'))).toBe(false)
      expect(JSON.parse(readFileSync(receiptPath, 'utf8'))).toEqual(receipt)

      writeFileSync(sourcePath, correct)
      await runInit({ task, run: defaultRun(task.run_id) }, { runDir, qaPlan: sourcePath })
      expect(readFileSync(join(runDir, 'context', 'qa_plan_input.md'), 'utf8')).toBe(correct)
      expect(JSON.parse(readFileSync(receiptPath, 'utf8'))).toEqual(receipt)
    } finally {
      if (priorMode === undefined) delete process.env.QA_BROWSER_EXECUTION_POLICY_MODE
      else process.env.QA_BROWSER_EXECUTION_POLICY_MODE = priorMode
    }
  })
})
