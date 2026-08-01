// Unit tests for pipeline/stageStateSeed.mjs — the pure builders extracted from
// stageDispatch's main. Every one of these seams was invisible to the existing
// suite before this file: main built them inline, so nothing could reach them
// without standing up a whole run directory and a stage handler.

import { describe, it, expect } from 'vitest'
import { parseEnvsJson, initialRunFlags, loadStateSeed } from '../../lib/pipeline/stageStateSeed.mjs'

describe('parseEnvsJson', () => {
  it('returns the parsed value and no warning for well-formed JSON', () => {
    expect(parseEnvsJson('{"library":[{"url":"https://x"}]}')).toEqual({
      envs: { library: [{ url: 'https://x' }] },
      warning: null,
    })
  })

  it('distinguishes "no envs supplied" from "envs supplied and broken"', () => {
    // Absent and empty are silent: run.sh legitimately omits the variable, and a
    // warning there would fire on every ordinary local invocation.
    expect(parseEnvsJson(undefined)).toEqual({ envs: null, warning: null })
    expect(parseEnvsJson('')).toEqual({ envs: null, warning: null })

    // Malformed is not silent — this is the case that must never be swallowed,
    // because envs=null makes loadState fall back to disk and the run then
    // proceeds against the WRONG environment rather than failing.
    const broken = parseEnvsJson('{not json')
    expect(broken.envs).toBeNull()
    expect(broken.warning).toMatch(/^\[envs\] Failed to parse QA_BROWSER_ENVS_JSON: /)
  })

  it('treats a literal JSON null as valid, not as a parse failure', () => {
    expect(parseEnvsJson('null')).toEqual({ envs: null, warning: null })
  })
})

describe('initialRunFlags', () => {
  it('keeps the browser headless unless the value is exactly "false"', () => {
    expect(initialRunFlags({}, {}).headless).toBe(true)
    expect(initialRunFlags({}, { QA_BROWSER_HEADLESS: 'FALSE' }).headless).toBe(true)
    expect(initialRunFlags({}, { QA_BROWSER_HEADLESS: '0' }).headless).toBe(true)
    expect(initialRunFlags({}, { QA_BROWSER_HEADLESS: 'false' }).headless).toBe(false)
  })

  it('requires exactly "true" to skip confirmation', () => {
    expect(initialRunFlags({}, {}).skip_confirm).toBe(false)
    expect(initialRunFlags({}, { QA_BROWSER_SKIP_CONFIRM: 'TRUE' }).skip_confirm).toBe(false)
    expect(initialRunFlags({}, { QA_BROWSER_SKIP_CONFIRM: 'true' }).skip_confirm).toBe(true)
  })

  it('omits objects_to_create_seed entirely when no seed was passed', () => {
    expect('objects_to_create_seed' in initialRunFlags({}, {})).toBe(false)
    expect(initialRunFlags({ objectsToCreate: '/o.json' }, {}).objects_to_create_seed).toBe('/o.json')
  })

  it('captures the requested scenario scope before any stage can pause', () => {
    expect(initialRunFlags({ scenarioFilter: 'priority:P0' }, {}))
      .toMatchObject({ scenario_filter: 'priority:P0' })
  })
})

describe('loadStateSeed', () => {
  it('defaults runId to "unknown" and resolves qaPlanPath opts-first, then env, then empty', () => {
    expect(loadStateSeed({}, {}, null, {})).toEqual({ runId: 'unknown', qaPlanPath: '', envs: null, flags: {} })
    expect(loadStateSeed({}, { RUN_ID: 'r1', QA_PLAN: '/from-env.md' }, null, {}).runId).toBe('r1')
    expect(loadStateSeed({}, { QA_PLAN: '/from-env.md' }, null, {}).qaPlanPath).toBe('/from-env.md')
    expect(loadStateSeed({ qaPlan: '/from-opts.md' }, { QA_PLAN: '/from-env.md' }, null, {}).qaPlanPath)
      .toBe('/from-opts.md')
  })

  it('passes envs and flags through untouched', () => {
    const envs = { library: [] }
    const flags = { headless: false }
    const seed = loadStateSeed({}, {}, envs, flags)
    expect(seed.envs).toBe(envs)
    expect(seed.flags).toBe(flags)
  })

  it('gives both entry-flow call sites identical runId/qaPlanPath/envs, differing only in flags', () => {
    // The reason this builder exists: main restated these three fields separately
    // at the initial load and at the post-reconcile reload, so they could drift
    // apart — a reload that dropped envs would silently resume against disk.
    const opts = { qaPlan: '/plan.md' }
    const env = { RUN_ID: 'r7', QA_PLAN: '/ignored.md' }
    const envs = { library: [{ url: 'https://x' }] }
    const initial = loadStateSeed(opts, env, envs, initialRunFlags(opts, env))
    const reload = loadStateSeed(opts, env, envs, { headless: false, skip_confirm: true })

    const { flags: _initialFlags, ...initialRest } = initial
    const { flags: _reloadFlags, ...reloadRest } = reload
    expect(reloadRest).toEqual(initialRest)
    expect(reload.flags).not.toEqual(initial.flags)
  })
})
