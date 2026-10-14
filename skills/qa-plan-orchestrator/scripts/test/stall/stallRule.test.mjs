import { describe, it, expect, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  failureFingerprint, recordFailedAttempt, clearStall, applyStallRule, STALL_LEDGER_FILE, STALL_EXIT_CODE,
} from '../../lib/stall/stallRule.mjs'
import { failingCheckpointIds } from '../../lib/stall/checkpointFailures.mjs'
import { isOperatorAskHalt } from '../../../../../lib/run-trace/operatorHalt.mjs'
import { OrchestratorSpawnSignal } from '../../lib/spawnAgents.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const TEST_DIR = dirname(fileURLToPath(import.meta.url))
const RUN_PHASE = resolve(TEST_DIR, '..', '..', 'lib', 'runPhase.mjs')
const dirs = []
const tempDir = (prefix) => { const d = mkdtempSync(join(tmpdir(), prefix)); dirs.push(d); return d }
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }) })

describe('failure fingerprint', () => {
  it('is phase + reason code + the sorted set of failing IDs', () => {
    expect(failureFingerprint({ phaseId: 'phase5b', reasonCode: 'X_Y', ids: ['b', 'a', 'a'] })).toBe('phase5b|X_Y|a,b')
    expect(failureFingerprint({ phaseId: 'p', reasonCode: 'X_Y', ids: ['a', 'b'] }))
      .toBe(failureFingerprint({ phaseId: 'p', reasonCode: 'X_Y', ids: ['b', 'a'] }))
  })
})

describe('stall rule', () => {
  it('halts on the second identical failure with an operator-ask Stall halt naming the decision', async () => {
    const runDir = tempDir('stall-')
    const args = { runDir, phaseId: 'phase5b', reasonCode: 'PHASE5B_CHECKPOINTS_RECURRING', ids: ['Checkpoint 7', 'Checkpoint 1'], question: 'Which change resolves them?' }
    expect(await recordFailedAttempt(args)).toBeNull()
    const halt = await recordFailedAttempt({ ...args, ids: ['Checkpoint 1', 'Checkpoint 7'] })
    expect(halt.code).toBe(STALL_EXIT_CODE)
    expect(halt.message).toMatch(/^HALT_STALL$/m)
    expect(halt.message).toContain('Stall:')
    expect(halt.message).toContain('QUESTION: Which change resolves them?')
    expect(isOperatorAskHalt(halt.message)).toBe(true)
  })

  it('keeps going when the fingerprint changes, and a success clears the record', async () => {
    const runDir = tempDir('stall-')
    const base = { runDir, phaseId: 'p', reasonCode: 'R_X', question: 'q' }
    expect(await recordFailedAttempt({ ...base, ids: ['a'] })).toBeNull()
    expect(await recordFailedAttempt({ ...base, ids: ['a', 'b'] })).toBeNull()
    await clearStall({ runDir, phaseId: 'p' })
    expect(await recordFailedAttempt({ ...base, ids: ['a', 'b'] })).toBeNull()
    expect(JSON.parse(readFileSync(join(runDir, STALL_LEDGER_FILE), 'utf8')).p.attempts).toBe(1)
  })

  it('passes spawn signals and redispatch progress through untouched', async () => {
    const runDir = tempDir('stall-')
    const signal = new OrchestratorSpawnSignal('x')
    expect(await applyStallRule({ runDir, phaseId: 'p', error: signal, question: 'q' })).toBe(signal)
    const progress = new Error('SPINE_REVIEW_REDISPATCHED: resume')
    await applyStallRule({ runDir, phaseId: 'p', error: progress, question: 'q' })
    expect(await applyStallRule({ runDir, phaseId: 'p', error: progress, question: 'q' })).toBe(progress)
    expect(existsSync(join(runDir, STALL_LEDGER_FILE))).toBe(false)
  })
})

describe('phase 5b checkpoint failures', () => {
  it('parses failing checkpoint rows (BCIN-152 r2-r4 shape)', () => {
    const audit = [
      '- Foundational | Checkpoint 1 | fail | ledger | x',
      '- Foundational | Checkpoint 2 | fail | notes | y',
      '- Integration | Checkpoint 3 | pass | notes | none',
      '| Risk Containment | Checkpoint 7 | fail | notes | z |',
      '- Standard | Checkpoint 10 | FAIL | notes | w',
    ].join('\n')
    expect(failingCheckpointIds(audit)).toEqual(['Checkpoint 1', 'Checkpoint 2', 'Checkpoint 7', 'Checkpoint 10'])
  })
})

describe('phase 2.5 through the dispatch seam', () => {
  it('halts with a Stall on the second identical routing failure instead of re-asking', () => {
    const runDir = tempDir('stall-p25-')
    const mapDir = tempDir('stall-map-')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'BCIN-9958', current_phase: 'phase_2_artifact_index', feature_summary: 'x', jira_labels: [] }))
    writeFileSync(join(runDir, 'run.json'), '{}')
    const run = () => spawnSync(process.execPath, [RUN_PHASE, 'phase2_5', 'BCIN-9958', runDir], {
      timeout: NODE_TIMEOUT_MS, encoding: 'utf8',
      env: { ...process.env, TEST_SPAWN_OUTPUT_MODE: 'materialize', SPAWN_BRIDGE: 'stub', FQPO_PARITY_MAP_DIR: mapDir, FQPO_FEATURE_TYPE: '' },
    })
    const first = run()
    expect(first.status).toBe(5)
    const second = run()
    expect(second.status).toBe(STALL_EXIT_CODE)
    const out = `${second.stdout}${second.stderr}`
    expect(out).toMatch(/^HALT_STALL$/m)
    expect(out).toMatch(/QUESTION: What is the feature-type decision for BCIN-9958/)
    const halt = readFileSync(join(runDir, 'halt_phase2_5.md'), 'utf8')
    expect(halt).toContain('HALT_STALL')
    expect(isOperatorAskHalt(halt)).toBe(true)
  }, 120_000)
})
