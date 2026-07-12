import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const RUN_PHASE = join(SKILL_ROOT, 'scripts', 'lib', 'runPhase.mjs')

function makeRunDir(base, task) {
  const runDir = join(base, task.feature_id)
  mkdirSync(runDir, { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ current_phase: 'phase_0_runtime_setup', ...task }))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: task.feature_id }))
  return runDir
}

describe('phase0_5 (subprocess smoke)', () => {
  let base
  beforeEach(() => { base = mkdtempSync(join(tmpdir(), 'p05-')) })
  afterEach(() => { rmSync(base, { recursive: true, force: true }) })

  it('skips cleanly when no figma url is seeded', () => {
    const runDir = makeRunDir(base, { feature_id: 'BCIN-0001', seed_figma_url: null })
    const res = spawnSync(process.execPath, [RUN_PHASE, 'phase0_5', 'BCIN-0001', runDir], { cwd: SKILL_ROOT, encoding: 'utf8' })
    expect(res.status).toBe(0)
    expect(res.stdout).toMatch(/PHASE_0_5_SKIPPED/)
  })

  it('finalizes PROVISIONAL when figma capture fails but --allow-provisional-ux is set', () => {
    const runDir = makeRunDir(base, { feature_id: 'BCIN-0002', seed_figma_url: 'https://www.figma.com/design/x/Y' })
    const res = spawnSync(process.execPath, [RUN_PHASE, 'phase0_5', 'BCIN-0002', runDir],
      { cwd: SKILL_ROOT, encoding: 'utf8', env: { ...process.env, FQPO_ALLOW_PROVISIONAL_UX: 'true' } })
    expect(res.status).toBe(0)
    expect(res.stdout).toMatch(/PHASE_0_5_PROVISIONAL/)
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.provisional).toEqual([expect.objectContaining({ kind: 'figma-pending' })])
  })

  // P0 pre-landing finding: an unreachable CDP endpoint (no browser at all — never even
  // reached a Figma page) must not be diagnosed as "a login wall was detected". That
  // fabricated diagnosis sends the operator toward the wrong remediation (re-login)
  // forever, when the real problem is that no browser is attached. Pointing FQPO_CDP_URL
  // at a closed port deterministically reproduces "no browser reachable" without needing
  // a live browser.
  it('halts with the TRUE capture-failure reason, not a fabricated login-wall diagnosis, when no browser is reachable', () => {
    const runDir = makeRunDir(base, { feature_id: 'BCIN-0003', seed_figma_url: 'https://www.figma.com/design/x/Y' })
    const res = spawnSync(process.execPath, [RUN_PHASE, 'phase0_5', 'BCIN-0003', runDir],
      { cwd: SKILL_ROOT, encoding: 'utf8', env: { ...process.env, FQPO_CDP_URL: 'http://127.0.0.1:19222' } })
    expect(res.status).toBe(3)
    expect(res.stdout).toMatch(/HALT_UX_PREFLIGHT/)
    expect(res.stdout).not.toMatch(/a login wall was detected/)
    expect(res.stdout).toMatch(/cdp-unreachable/)
  })
})
