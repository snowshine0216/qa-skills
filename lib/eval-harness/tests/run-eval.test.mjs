import { describe, it, expect } from 'vitest'
import { spawnResilient } from '../../../test-support/spawnResilient.mjs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveJudgeMode, shouldFailExit } from '../run-eval.mjs'

// Measured, not guessed: these children were timed across a full idle run and
// three concurrent full-suite runs. The slowest sample in the repo was 13.6s and
// none of 417 exceeded 15s, so 30000 leaves >2x headroom over the measured tail —
// only a genuinely wedged child trips it. Bounding is the point: an unbounded slow
// child surfaces as a vitest testTimeout naming the TEST, while a bound surfaces as
// ETIMEDOUT naming the SPAWN, and spawnResilient then gives the transient one a retry.
//
// Comments go ABOVE the declaration: numericConstants() anchors on `\s*$`, so a
// trailing `// why` makes the value unresolvable and the gate silently falls back
// to its 30000 default.
const SPAWN_TIMEOUT_MS = 30000
// 1 x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS
const ONE_SPAWN_BUDGET_MS = 60000

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const RUN_EVAL = resolve(REPO_ROOT, 'lib/eval-harness/run-eval.mjs')

describe('shouldFailExit', () => {
  it('returns false when no unexpected verdicts, even if pass_rate < 1', () => {
    expect(shouldFailExit({ unexpected_count: 0, pass_rate: 0.75 })).toBe(false)
  })
  it('returns true when any verdict is unexpected', () => {
    expect(shouldFailExit({ unexpected_count: 1, pass_rate: 0.75 })).toBe(true)
  })
  it('returns false when all verdicts match expected and pass_rate is 1', () => {
    expect(shouldFailExit({ unexpected_count: 0, pass_rate: 1 })).toBe(false)
  })
  it('returns false with unexpected_count=0 and pass_rate=0 (all expected failures)', () => {
    expect(shouldFailExit({ unexpected_count: 0, pass_rate: 0 })).toBe(false)
  })
})

describe('resolveJudgeMode', () => {
  it('defaults to stub when no CLI flag or env override is set', () => {
    expect(resolveJudgeMode({}, {})).toBe('stub')
  })

  it('switches to dispatch when ENABLE_LLM_GRADER=true and no CLI flag is provided', () => {
    expect(resolveJudgeMode({}, { ENABLE_LLM_GRADER: 'true' })).toBe('dispatch')
  })

  it('lets explicit --judge-mode override ENABLE_LLM_GRADER', () => {
    expect(resolveJudgeMode({ judgeMode: 'stub' }, { ENABLE_LLM_GRADER: 'true' })).toBe('stub')
  })
})

describe('run-eval.mjs CLI smoke tests', () => {
  it('--help exits 0 and prints usage with all flags', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const result = spawnResilient(process.execPath, [RUN_EVAL, '--help'], {
      timeout: SPAWN_TIMEOUT_MS,
      cwd: REPO_ROOT,
      encoding: 'utf8',
    })
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('Usage:')
    expect(result.stdout).toContain('--adapter')
    expect(result.stdout).toContain('--cases')
    expect(result.stdout).toContain('--concurrency')
    expect(result.stdout).toContain('--judge-mode')
    expect(result.stdout).toContain('--cleanup')
  })

  it('unknown adapter exits 2 with error message', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const result = spawnResilient(process.execPath, [RUN_EVAL, '--adapter', 'nonexistent-adapter'], {
      timeout: SPAWN_TIMEOUT_MS,
      cwd: REPO_ROOT,
      encoding: 'utf8',
    })
    expect(result.status).toBe(2)
    expect(result.stderr).toContain('nonexistent-adapter')
  })

  it('missing cases file exits 2 with error message', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const result = spawnResilient(process.execPath, [RUN_EVAL, '--cases', '/nonexistent/path/cases.json'], {
      timeout: SPAWN_TIMEOUT_MS,
      cwd: REPO_ROOT,
      encoding: 'utf8',
    })
    expect(result.status).toBe(2)
  })
})
