import { describe, it, expect, beforeEach, afterEach } from 'vitest'

// This file uses the ASYNC `spawn()`, which the spawnSync-family sweep that bounded the
// rest of this suite never looked at — its file filter matched only
// spawnSync/spawnResilient/execFileSync/execSync, so this file was never scanned at all.
// It is the only bare-`spawn()` call site in the tree.
//
// The two children are deliberately started before either is awaited, so they genuinely
// contend on the lockfile; that contention IS the property under test and it makes the
// pair slow under load. Measured at 25.0s max across 12 runs at 6x concurrency (0.1s idle),
// against the 30000 default it was failing on. 90000 is ~3.6x the measured worst case.
//
// The spawns are left UNBOUNDED on purpose: there is no retry wrapper here, so a spawn
// timeout would surface as the same failed assertion the test budget already produces,
// while inventing a bound for a child whose real distribution was never measured per-child.
const CONCURRENT_SPAWN_BUDGET_MS = 90000
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { commitUnit } from '../lib/unit-commit/atomicUnitCommit.mjs'
import { readEvents } from '../lib/unit-commit/eventsLogger.mjs'

const SKILL_ROOT = join(import.meta.dirname, '..', '..')

function makeRunDir() {
  const dir = mkdtempSync(join(tmpdir(), 'conc-'))
  writeFileSync(join(dir, 'run.json'), JSON.stringify({ run_id: 'R', started_at: '2026-05-04T00:00:00Z' }))
  return dir
}
function seedScenario(runDir, id) {
  mkdirSync(join(runDir, 'scenarios', id), { recursive: true })
  writeFileSync(join(runDir, 'scenarios', id, 'result.json'), JSON.stringify({
    scenario_id: id, status: 'pass', started_at: '2026-05-04T00:00:00Z', completed_at: '2026-05-04T00:01:00Z', steps_total: 1, steps_pass: 1,
  }))
  writeFileSync(join(runDir, `spawn_manifest_exec_${id}.json`), JSON.stringify({
    requests: [{ openclaw: { agentName: 'qa-scenario-executor', args: { label: `execute-${id}`, task: 'y'.repeat(40), output_file: join(runDir, 'scenarios', id, 'result.json') }, env: { QA_BROWSER_UNIT_ID: id } } }],
  }))
}

describe('commitUnit — inter-process concurrency (C4)', () => {
  let runDir
  beforeEach(() => { runDir = makeRunDir() })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('two concurrent in-process commits on distinct scenarios produce consistent events + run_usage', async () => {
    seedScenario(runDir, 'scenario-a')
    seedScenario(runDir, 'scenario-b')
    await Promise.all([
      commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-a' }),
      commitUnit({ runDir, kind: 'scenario', unitId: 'scenario-b' }),
    ])
    const events = await readEvents(runDir)
    const ends = events.filter(e => e.kind === 'scenario_end').map(e => e.scenario_id).sort()
    expect(ends).toEqual(['scenario-a', 'scenario-b'])      // no lost scenario_end
    expect(existsSync(join(runDir, 'run_usage.json'))).toBe(true)
    expect(existsSync(join(runDir, '.commit.lock'))).toBe(false)
  })

  // F6: launch both processes truly concurrently (async spawn, not spawnSync back-to-back)
  it('two SEPARATE Node processes committing concurrently do not lose events.jsonl updates', { timeout: CONCURRENT_SPAWN_BUDGET_MS }, async () => {
    seedScenario(runDir, 'scenario-c')
    seedScenario(runDir, 'scenario-d')
    const runner = (id) => `import { commitUnit } from ${JSON.stringify(join(SKILL_ROOT, 'scripts/lib/unit-commit/atomicUnitCommit.mjs'))}; await commitUnit({ runDir: ${JSON.stringify(runDir)}, kind: 'scenario', unitId: ${JSON.stringify(id)} });`

    // Start both processes simultaneously so they genuinely contend on the lockfile.
    function spawnAsync(code) {
      return new Promise((resolve, reject) => {
        const child = spawn(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' })
        let stdout = ''
        let stderr = ''
        child.stdout?.on('data', (d) => { stdout += d })
        child.stderr?.on('data', (d) => { stderr += d })
        child.on('close', (status) => resolve({ status, stdout, stderr }))
        child.on('error', reject)
      })
    }

    // Start BOTH before awaiting either (genuine overlap)
    const p1Promise = spawnAsync(runner('scenario-c'))
    const p2Promise = spawnAsync(runner('scenario-d'))
    const [p1, p2] = await Promise.all([p1Promise, p2Promise])

    expect(p1.status).toBe(0)
    expect(p2.status).toBe(0)
    const lines = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').filter(Boolean)
    const ends = lines.map(l => JSON.parse(l)).filter(e => e.kind === 'scenario_end').map(e => e.scenario_id).sort()
    expect(ends).toEqual(['scenario-c', 'scenario-d'])      // both end-events survived inter-process contention
    expect(existsSync(join(runDir, '.commit.lock'))).toBe(false)
  })
})
