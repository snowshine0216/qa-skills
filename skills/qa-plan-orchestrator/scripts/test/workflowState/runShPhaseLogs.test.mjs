// S3: run.sh persists each dispatched phase's captured output to
// logs/<phase>-r<n>.log. Today that output is captured into `$out`, printed
// once, grepped twice and dropped — so the WARN line the trace writer emits on
// stdout when a trace write is lost has nowhere to survive, and neither does a
// halt block from a phase that already exited.
//
// The hard constraint is that the log must not be able to change how a run
// fails. run.sh:236 is `out="$(node ... 2>&1)"` under `set -Eeuo pipefail`, and
// the last test here is the one that matters: with the log destination made
// unwritable, a passing phase must still pass and a failing phase must still
// fail with ITS OWN exit code.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..')
const RUN_SH = join(REPO_ROOT, 'skills/qa-plan-orchestrator/scripts/run.sh')

function makeRunDir(task) {
  const dir = mkdtempSync(join(tmpdir(), 'fqpo-runsh-logs-'))
  mkdirSync(join(dir, 'context'), { recursive: true })
  mkdirSync(join(dir, 'drafts'), { recursive: true })
  writeFileSync(join(dir, 'task.json'), JSON.stringify(task), 'utf8')
  return dir
}

function writePhaseStub(runDir, body) {
  const stubPath = join(runDir, 'runPhaseStub.mjs')
  writeFileSync(stubPath, body, 'utf8')
  return stubPath
}

function runOrchestrator(runDir, phaseStub) {
  return spawnSync('bash', [RUN_SH, 'BCIN-TEST', '--resume', '--dry-run'], {
    cwd: REPO_ROOT,
    env: { ...process.env, FQPO_RUN_DIR: runDir, FQPO_RUN_PHASE_BIN: phaseStub, SPAWN_BRIDGE: 'orchestrator' },
    encoding: 'utf8',
    timeout: 60_000,
  })
}

const logNames = (runDir) => (existsSync(join(runDir, 'logs')) ? readdirSync(join(runDir, 'logs')).sort() : [])

function withRunDir(task, fn) {
  const runDir = makeRunDir(task)
  try { return fn(runDir) } finally { rmSync(runDir, { recursive: true, force: true }) }
}

// Every gate is already reached, so every phase skips EXCEPT the one named by
// return_to_phase — decidePhaseLifecycle's rerunRequested branch. That gives a
// run in which exactly one phase is dispatched.
const ALL_COMPLETE = { feature_id: 'BCIN-TEST', generator: 'comprehensive', current_phase: 'phase_7_finalization' }
const ONLY = (phaseId, extra = {}) => ({ ...ALL_COMPLETE, return_to_phase: phaseId, ...extra })
const ONLY_PHASE0 = ONLY('phase0')

describe('run.sh — per-phase, per-round logs', () => {
  it('writes the dispatched phase\'s captured output to logs/<phase>-r<n>.log', { timeout: 70_000 }, () => {
    withRunDir(ONLY_PHASE0, (runDir) => {
      const stub = writePhaseStub(runDir, `
console.log('hello from the phase')
console.error('and this went to stderr')
console.log('PHASE_ALREADY_COMPLETE: phase0')
`)
      const result = runOrchestrator(runDir, stub)
      expect(result.status).toBe(0)
      expect(logNames(runDir)).toEqual(['phase0-r1.log'])
      const log = readFileSync(join(runDir, 'logs', 'phase0-r1.log'), 'utf8')
      expect(log).toContain('hello from the phase')
      expect(log).toContain('and this went to stderr')
    })
  })

  it('names the log by the SAME round the cost-event lifecycle used', { timeout: 70_000 }, () => {
    withRunDir(ONLY('phase4a', { phase4a_round: 2 }), (runDir) => {
      const stub = writePhaseStub(runDir, `console.log('drafting'); console.log('PHASE_ALREADY_COMPLETE: phase4a')`)
      runOrchestrator(runDir, stub)
      expect(logNames(runDir)).toEqual(['phase4a-r3.log'])
      expect(readFileSync(join(runDir, 'logs', 'phase4a-r3.log'), 'utf8')).toContain('drafting')
    })
  })

  it('a phase skipped in bash writes no log — it was never dispatched', { timeout: 70_000 }, () => {
    withRunDir(ALL_COMPLETE, (runDir) => {
      const stub = writePhaseStub(runDir, `console.log('should never run')`)
      const result = runOrchestrator(runDir, stub)
      expect(result.status).toBe(0)
      expect(logNames(runDir)).toEqual([])
    })
  })

  it('keeps both halves of a phase split across a spawn in one round log', { timeout: 125000 }, () => {
    withRunDir(ONLY_PHASE0, (runDir) => {
      const stub = writePhaseStub(runDir, `console.log('first pass'); console.log('PHASE_ALREADY_COMPLETE: phase0')`)
      runOrchestrator(runDir, stub)
      writeFileSync(stub, `console.log('second pass'); console.log('PHASE_ALREADY_COMPLETE: phase0')`, 'utf8')
      writeFileSync(join(runDir, 'task.json'), JSON.stringify(ONLY_PHASE0), 'utf8')
      runOrchestrator(runDir, stub)
      const log = readFileSync(join(runDir, 'logs', 'phase0-r1.log'), 'utf8')
      expect(log).toContain('first pass')
      expect(log).toContain('second pass')
    })
  })
})

describe('run.sh — the log can never change how a run fails', () => {
  it('propagates the phase\'s own exit code', { timeout: 70_000 }, () => {
    withRunDir(ONLY_PHASE0, (runDir) => {
      const stub = writePhaseStub(runDir, `console.log('boom'); process.exit(7)`)
      expect(runOrchestrator(runDir, stub).status).toBe(7)
    })
  })

  // `logs` as a regular FILE makes mkdir and the append both fail. Under
  // `set -Eeuo pipefail` a `| tee` in the capture pipeline would have handed
  // pipefail the RIGHTMOST non-zero status, turning this into a phase failure.
  it('an unwritable log destination does not fail a passing phase', { timeout: 70_000 }, () => {
    withRunDir(ONLY_PHASE0, (runDir) => {
      writeFileSync(join(runDir, 'logs'), 'not a directory', 'utf8')
      const stub = writePhaseStub(runDir, `console.log('PHASE_ALREADY_COMPLETE: phase0')`)
      const result = runOrchestrator(runDir, stub)
      expect(result.status).toBe(0)
    })
  })

  it('an unwritable log destination does not change a failing phase\'s exit code', { timeout: 70_000 }, () => {
    withRunDir(ONLY_PHASE0, (runDir) => {
      writeFileSync(join(runDir, 'logs'), 'not a directory', 'utf8')
      const stub = writePhaseStub(runDir, `console.log('boom'); process.exit(7)`)
      expect(runOrchestrator(runDir, stub).status).toBe(7)
    })
  })

  it('still relays SPAWN_MANIFEST and exits 0 with the log destination broken', { timeout: 70_000 }, () => {
    withRunDir(ONLY_PHASE0, (runDir) => {
      writeFileSync(join(runDir, 'logs'), 'not a directory', 'utf8')
      const stub = writePhaseStub(runDir, `console.log('SPAWN_MANIFEST: /tmp/m.json')`)
      const result = runOrchestrator(runDir, stub)
      expect(result.status).toBe(0)
      expect(result.stdout).toContain('SPAWN_MANIFEST: /tmp/m.json')
    })
  })

  it('leaves the captured output intact on stdout, exactly as before', { timeout: 70_000 }, () => {
    withRunDir(ONLY_PHASE0, (runDir) => {
      const stub = writePhaseStub(runDir, `console.log('visible line'); console.log('PHASE_ALREADY_COMPLETE: phase0')`)
      expect(runOrchestrator(runDir, stub).stdout).toContain('visible line')
    })
  })
})
