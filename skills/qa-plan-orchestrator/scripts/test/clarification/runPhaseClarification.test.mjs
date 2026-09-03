import { afterEach, describe, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { overlaySpine, proposal } from './fixtures.mjs'

const TEST_DIR = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = resolve(TEST_DIR, '..', '..', '..')
const RUN_PHASE = join(SKILL_ROOT, 'scripts', 'lib', 'runPhase.mjs')
const dirs = []

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true })
})

function seedRun(dir, featureId) {
  mkdirSync(join(dir, 'context'), { recursive: true })
  mkdirSync(join(dir, 'clarification'), { recursive: true })
  writeFileSync(join(dir, 'task.json'), JSON.stringify({
    feature_id: featureId,
    current_phase: 'phase_2_5_coverage_spine',
    overall_status: 'in_progress',
  }))
  writeFileSync(join(dir, 'run.json'), JSON.stringify({}))
  writeFileSync(join(dir, 'coverage_spine.json'), `${JSON.stringify(overlaySpine(['compose', 'consume']), null, 2)}\n`)
  writeFileSync(
    join(dir, 'clarification', 'candidate_claims.json'),
    `${JSON.stringify([proposal({ proposed_closing_values: [] })], null, 2)}\n`,
  )
}

function runPhase(featureId, runDir) {
  return spawnSync(process.execPath, [RUN_PHASE, 'phase_clarification', featureId, runDir], {
    timeout: NODE_TIMEOUT_MS,
    encoding: 'utf8',
    env: {
      ...process.env,
      TEST_SPAWN_OUTPUT_MODE: 'materialize',
      SPAWN_BRIDGE: 'stub',
    },
  })
}

describe('runPhase.mjs phase_clarification', () => {
  it('exits 9 and prints HALT_CLARIFICATION_UNRESOLVED for a two-item materialized packet', () => {
    const dir = mkdtempSync(join(tmpdir(), 'qpo-clarification-phase-'))
    dirs.push(dir)
    seedRun(dir, 'WIDGET-1')
    const res = runPhase('WIDGET-1', dir)
    const out = `${res.stdout}${res.stderr}`
    expect(res.status, out).toBe(9)
    expect(out).toContain('HALT_CLARIFICATION_UNRESOLVED')
    expect(out).toMatch(/NEXT_ACTION:/)
    expect(out).toMatch(/--resume/)
    const task = JSON.parse(readFileSync(join(dir, 'task.json'), 'utf8'))
    expect(task.current_phase).toBe('phase_clarification')
    expect(task.overall_status).toBe('blocked')
  })
})
