import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const RUN_PHASE = join(SKILL_ROOT, 'scripts', 'lib', 'runPhase.mjs')

function makeRunDir(base, task) {
  const runDir = join(base, task.feature_id)
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ current_phase: 'phase_0_runtime_setup', ...task }))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: task.feature_id }))
  return runDir
}

// ADR 0026: the probe is now an agent dispatch, so these smoke tests seed the artifact the
// probe subagent is contracted to write. That is both closer to production than the old
// closed-port trick (which only ever exercised one failure mode) and fully offline — no
// browser, no network, no spawned agent.
const seedProbe = (runDir, featureId, obj) =>
  writeFileSync(join(runDir, `ux_access_probe_${featureId}.json`), JSON.stringify(obj), 'utf8')

const NEVER_REACHED = { tier: 'browser', reached: false, failure: 'no window opened: playwright-cli not found' }
const LOGIN_WALL = { tier: 'browser', reached: true, pathname: '/email_only', hasEmailInput: true, bodyText: 'Log in to Figma to continue' }
const AUTHED = { tier: 'mcp', reached: true, pathname: '/design/x/Y', hasEmailInput: false, bodyText: 'Canvas' }

describe('phase0_5 (subprocess smoke)', () => {
  let base
  beforeEach(() => { base = mkdtempSync(join(tmpdir(), 'p05-')) })
  afterEach(() => { rmSync(base, { recursive: true, force: true }) })

  it('skips cleanly when no figma url is seeded', () => {
    const runDir = makeRunDir(base, { feature_id: 'BCIN-0001', seed_figma_url: null })
    const res = spawnSync(process.execPath, [RUN_PHASE, 'phase0_5', 'BCIN-0001', runDir], { timeout: NODE_TIMEOUT_MS, cwd: SKILL_ROOT, encoding: 'utf8' })
    expect(res.status).toBe(0)
    expect(res.stdout).toMatch(/PHASE_0_5_SKIPPED/)
  })

  it('uses provided local frames before a seeded figma URL and dispatches no live probe', () => {
    const featureId = 'BCIN-LOCAL'
    const runDir = makeRunDir(base, { feature_id: featureId, seed_figma_url: 'https://www.figma.com/design/x/Y' })
    const frameDir = join(runDir, 'context', 'figma_frames')
    mkdirSync(frameDir, { recursive: true })
    writeFileSync(join(frameDir, 'frame.png'), 'png')
    writeFileSync(join(runDir, 'context', `figma_frames_manifest_${featureId}.json`), JSON.stringify({
      schema_version: 1,
      source: { kind: 'provided_local', declared_by: 'cli' },
      frames: [{ filename: 'frame.png', bytes: 3, sha256: createHash('sha256').update('png').digest('hex') }],
    }))

    const res = spawnSync(process.execPath, [RUN_PHASE, 'phase0_5', featureId, runDir], {
      timeout: NODE_TIMEOUT_MS,
      cwd: SKILL_ROOT,
      encoding: 'utf8',
      env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' },
    })

    expect(res.status).toBe(0)
    expect(res.stdout).toMatch(/PHASE_0_5_COMPLETE: provided_local_frames/)
    expect(res.stdout).not.toMatch(/SPAWN_MANIFEST/)
    expect(existsSync(join(runDir, `ux_access_probe_${featureId}.json`))).toBe(false)
    expect(JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8')).provisional ?? []).toEqual([])
  })

  it('finalizes PROVISIONAL when access fails but --allow-provisional-ux is set', () => {
    const runDir = makeRunDir(base, { feature_id: 'BCIN-0002', seed_figma_url: 'https://www.figma.com/design/x/Y' })
    seedProbe(runDir, 'BCIN-0002', NEVER_REACHED)
    const res = spawnSync(process.execPath, [RUN_PHASE, 'phase0_5', 'BCIN-0002', runDir],
      { timeout: NODE_TIMEOUT_MS, cwd: SKILL_ROOT, encoding: 'utf8', env: { ...process.env, FQPO_ALLOW_PROVISIONAL_UX: 'true' } })
    expect(res.status).toBe(0)
    expect(res.stdout).toMatch(/PHASE_0_5_PROVISIONAL/)
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.provisional).toEqual([expect.objectContaining({ kind: 'figma-pending' })])
  })

  // P0 pre-landing finding, preserved across the ADR 0026 transport swap: a probe that
  // never reached a page at all must not be diagnosed as "a login wall". That fabricated
  // diagnosis sends the operator toward the wrong remediation (re-login) forever, when the
  // real problem is that no browser was reachable.
  it('halts with the TRUE never-reached reason, not a fabricated login-wall diagnosis', () => {
    const runDir = makeRunDir(base, { feature_id: 'BCIN-0003', seed_figma_url: 'https://www.figma.com/design/x/Y' })
    seedProbe(runDir, 'BCIN-0003', NEVER_REACHED)
    const res = spawnSync(process.execPath, [RUN_PHASE, 'phase0_5', 'BCIN-0003', runDir],
      { timeout: NODE_TIMEOUT_MS, cwd: SKILL_ROOT, encoding: 'utf8' })
    expect(res.status).toBe(3)
    expect(res.stdout).toMatch(/HALT_UX_PREFLIGHT/)
    expect(res.stdout).toMatch(/never reached — browser: no window opened/)
    expect(res.stdout).not.toMatch(/showed unauthenticated markers/)
    expect(existsSync(join(runDir, 'halt_phase0_5.md'))).toBe(true)
    expect(JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))).toMatchObject({
      current_phase: 'phase_0_5_ux_preflight', overall_status: 'blocked',
    })
    expect(JSON.parse(readFileSync(join(runDir, 'run.json'), 'utf8')).blocking_issues).toHaveLength(1)
  })

  it('halts with the login-wall reason when the design WAS reached but nobody is logged in', () => {
    const runDir = makeRunDir(base, { feature_id: 'BCIN-0004', seed_figma_url: 'https://www.figma.com/design/x/Y' })
    seedProbe(runDir, 'BCIN-0004', LOGIN_WALL)
    const res = spawnSync(process.execPath, [RUN_PHASE, 'phase0_5', 'BCIN-0004', runDir], { timeout: NODE_TIMEOUT_MS, cwd: SKILL_ROOT, encoding: 'utf8' })
    expect(res.status).toBe(3)
    expect(res.stdout).toMatch(/showed unauthenticated markers \(a login wall\)/)
    expect(res.stdout).toMatch(/log in inside the browser window/)
  })

  it('passes when the probe reports an authenticated design page', () => {
    const runDir = makeRunDir(base, { feature_id: 'BCIN-0005', seed_figma_url: 'https://www.figma.com/design/x/Y' })
    seedProbe(runDir, 'BCIN-0005', AUTHED)
    const res = spawnSync(process.execPath, [RUN_PHASE, 'phase0_5', 'BCIN-0005', runDir], { timeout: NODE_TIMEOUT_MS, cwd: SKILL_ROOT, encoding: 'utf8' })
    expect(res.status).toBe(0)
    expect(res.stdout).toMatch(/PHASE_0_5_COMPLETE/)
  })

  // ADR 0026 §3: the probe artifact is single-use. If it survived, runSingleAgent's
  // readiness check would re-read it on every later --resume and re-halt forever — even
  // after the operator had logged in and fixed the real problem.
  it('archives the probe away so a stale result cannot halt the next --resume', () => {
    const runDir = makeRunDir(base, { feature_id: 'BCIN-0006', seed_figma_url: 'https://www.figma.com/design/x/Y' })
    seedProbe(runDir, 'BCIN-0006', LOGIN_WALL)
    spawnSync(process.execPath, [RUN_PHASE, 'phase0_5', 'BCIN-0006', runDir], { timeout: NODE_TIMEOUT_MS, cwd: SKILL_ROOT, encoding: 'utf8' })
    expect(existsSync(join(runDir, 'ux_access_probe_BCIN-0006.json'))).toBe(false)
    expect(readdirSync(runDir).filter((f) => f.startsWith('ux_access_probe_pre-decision_'))).toHaveLength(1)
  })

  // The other half of the transport swap: with no probe artifact yet, phase 0.5 dispatches
  // the probe SUBAGENT (relayed as SPAWN_MANIFEST) rather than touching a browser itself.
  it('dispatches the in-app-first three-tier probe agent when no probe artifact exists yet', () => {
    const runDir = makeRunDir(base, { feature_id: 'BCIN-0007', seed_figma_url: 'https://www.figma.com/design/x/Y' })
    const res = spawnSync(process.execPath, [RUN_PHASE, 'phase0_5', 'BCIN-0007', runDir],
      { timeout: NODE_TIMEOUT_MS, cwd: SKILL_ROOT, encoding: 'utf8', env: { ...process.env, SPAWN_BRIDGE: 'orchestrator' } })
    expect(res.status).toBe(0)
    expect(res.stdout).toMatch(/SPAWN_MANIFEST: /)

    const manifestPath = res.stdout.match(/SPAWN_MANIFEST: (.+)/)[1].trim()
    const prompt = JSON.parse(readFileSync(manifestPath, 'utf8')).requests[0].dispatch.args.task
    expect(prompt).toContain('Codex in-app browser')     // tier 1: retains authorization
    expect(prompt).toContain('list_connected_browsers')  // tier 2: reuse the operator's Chrome
    expect(prompt).toContain('--headed')                 // tier 3: manual-login browser
    expect(prompt).not.toMatch(/9222|remote-debugging/)  // ADR 0026 §1
  })
})
