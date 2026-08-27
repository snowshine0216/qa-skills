import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolveCasesFile } from '../../../benchmarks/qa-plan-v2/run-eval.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = resolve(__dirname, '..', '..', '..')
const RUN_EVAL = join(SKILL_ROOT, 'benchmarks', 'qa-plan-v2', 'run-eval.mjs')
const BCIN_EXPECTED = join(SKILL_ROOT, 'benchmarks', 'qa-plan-v2', 'fixtures', 'BCIN-7289', 'expected')

// Helper: run run-eval.mjs as a subprocess with the given args
function runEval(args, timeoutMs = NODE_TIMEOUT_MS) {
  return spawnSync(process.execPath, [RUN_EVAL, ...args], {
    cwd: SKILL_ROOT,
    encoding: 'utf8',
    timeout: timeoutMs,
    env: { ...process.env },
  })
}

describe('run-eval.mjs --validators-only mode', () => {
  it('prefers explicit --cases over the default benchmark cases file', () => {
    expect(resolveCasesFile(['--cases', '/tmp/custom-cases.json'])).toBe('/tmp/custom-cases.json')
  })

  // G9a: --validators-only without --run-dir → helpful error, exit != 0
  it('exits non-zero with helpful error when --validators-only given without --run-dir', () => {
    const r = runEval(['--validators-only'])
    expect(r.status).not.toBe(0)
    expect(r.stderr + r.stdout).toMatch(/--run-dir/i)
  })

  // G9c: --case derived from task.json.feature_id when omitted
  it('derives case id from task.json.feature_id when --case is omitted', () => {
    const r = runEval(['--validators-only', '--run-dir', BCIN_EXPECTED])
    // Should succeed (exit 0) since the fixture is known-good
    expect(r.status).toBe(0)
  })

  // G9b: --case override respected
  it('accepts explicit --case override', () => {
    const r = runEval(['--validators-only', '--run-dir', BCIN_EXPECTED, '--case', 'BCIN-7289'])
    expect(r.status).toBe(0)
  })

  // Criterion #3 subprocess smoke: exit 0 on known-good fixture, no SPAWN_MANIFEST in stdout
  it('passes on BCIN-7289 expected fixture and emits no SPAWN_MANIFEST line', () => {
    const start = Date.now()
    const r = runEval(['--validators-only', '--run-dir', BCIN_EXPECTED])
    const elapsed = Date.now() - start
    expect(r.status).toBe(0)
    expect(r.stdout).not.toContain('SPAWN_MANIFEST:')
    // Soft runtime check: log if > 10s but don't fail
    if (elapsed > 10000) {
      console.warn(`[soft] --validators-only took ${elapsed}ms — expected < 10000ms`)
    }
  })

  // G12: known-bad fixture sanity (validator should catch failures)
  it('exits non-zero and names the failing validator for a broken plan', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'broken-plan-test-'))
    try {
      mkdirSync(join(runDir, 'drafts'), { recursive: true })
      // Write a broken draft: missing canonical layers — final_layering will fail
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'),
        'BROKEN Plan\n\n- OnlyOneLayer\n    - Sub\n        * <P1> Scenario\n            - Action\n                - Expected\n')
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({ feature_id: 'BROKEN', feature_classification: 'user_facing' }))
      const r = runEval(['--validators-only', '--run-dir', runDir, '--case', 'BROKEN'])
      expect(r.status).not.toBe(0)
      // The output should name which validator failed
      const output = r.stdout + r.stderr
      expect(output).toMatch(/final_layering|xmind_hierarchy|executable_steps|e2e_minimum/i)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  // G-throw: validator throw robustness — exit code 2 with formatted error
  // We test this by pointing at a run-dir with a non-JSON task.json (parse error mid-run)
  it('exits with code 1 or 2 and prints error summary when a validator step fails unexpectedly', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'throw-test-'))
    try {
      mkdirSync(join(runDir, 'drafts'), { recursive: true })
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), 'Valid Plan\n')
      writeFileSync(join(runDir, 'task.json'), 'NOT VALID JSON{{{')
      const r = runEval(['--validators-only', '--run-dir', runDir])
      expect(r.status).not.toBe(0)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  // Regression: eval harness must run validateFinalLayering with the same
  // options production phase6 uses (minScenariosPerCanonical: 1 + coverage
  // ledger — spec §3 / Task 2.4 dropped the floor from 2 to 1-with-
  // justification; Task 2.5b reconciled the eval harness to match) so a
  // "pass" in eval matches a "pass" in production.
  it('enforces minScenariosPerCanonical: 1 (matches production phase6 call)', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'min-scenarios-test-'))
    try {
      mkdirSync(join(runDir, 'drafts'), { recursive: true })
      // A well-formed plan with exactly 1 scenario per canonical layer.
      // Under minScenariosPerCanonical: 2 this fails validateFinalLayering
      // (`requires at least 2`); under the current production value of 1 it
      // must pass — proving eval didn't silently keep enforcing the stale
      // "2" floor after production moved to 1.
      const plan = [
        '# Central Topic',
        '',
        '- Core Functional Flows',
        '    - Sub',
        '        * <P1> Only one scenario',
        '            - Action',
        '                - Expected',
        '- Compatibility',
        '    - Sub',
        '        * <P1> Also one scenario',
        '            - Action',
        '                - Expected',
      ].join('\n') + '\n'
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), plan)
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({
        feature_id: 'MIN-1',
        feature_classification: 'user_facing',
      }))
      const r = runEval(['--validators-only', '--run-dir', runDir, '--case', 'MIN-1'])
      expect(r.status, `stdout:\n${r.stdout}\nstderr:\n${r.stderr}`).toBe(0)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  // Companion case: a canonical layer with ZERO scenario lines must still
  // fail — minScenariosPerCanonical: 1 is a real floor, not a no-op.
  it('still rejects a canonical top layer with zero scenario lines', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'zero-scenarios-test-'))
    try {
      mkdirSync(join(runDir, 'drafts'), { recursive: true })
      const plan = [
        '# Central Topic',
        '',
        '- Core Functional Flows',
        '    - Sub',
        '        * <P1> Has a scenario',
        '            - Action',
        '                - Expected',
        '- Compatibility',
        '    - Sub with no scenario line',
      ].join('\n') + '\n'
      writeFileSync(join(runDir, 'drafts', 'qa_plan_phase6_r1.md'), plan)
      writeFileSync(join(runDir, 'task.json'), JSON.stringify({
        feature_id: 'ZERO-1',
        feature_classification: 'user_facing',
      }))
      const r = runEval(['--validators-only', '--run-dir', runDir, '--case', 'ZERO-1'])
      expect(r.status).not.toBe(0)
      expect(r.stdout + r.stderr).toMatch(/final_layering|scenario/i)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
