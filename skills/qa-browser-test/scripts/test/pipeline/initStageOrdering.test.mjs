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
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runInit } from '../../lib/pipeline/initStage.mjs'
import { seedLockPath, seedNormalizedPath } from '../../lib/pipeline/initSeedLock.mjs'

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
