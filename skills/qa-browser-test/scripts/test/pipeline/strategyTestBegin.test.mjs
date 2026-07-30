// skills/qa-browser-test/scripts/test/pipeline/strategyTestBegin.test.mjs
// Where the strategy-test tree lands, and the four ways `strategy-test-run begin` can fail
// Stage 1 — both pinned against the pure functions rather than against a spawned child. The
// classification in particular is unreachable from a subprocess test, which can only arrange
// one of the four failure modes (a non-zero exit).
import { describe, it, expect } from 'vitest'
import { resolve } from 'node:path'
import {
  BEGIN_TIMEOUT_MS,
  resolveStrategyTestRunsRoot,
  buildBeginArgs,
  interpretBeginResult,
} from '../../lib/pipeline/strategyTestBegin.mjs'

const CTX = { cli: '/repo/bin/strategy-test-run', args: ['begin', 'RUN-1', '--json'] }
const HINT = '/repo/bin/strategy-test-run begin RUN-1 --json'

describe('resolveStrategyTestRunsRoot', () => {
  it('folds under the qa-browser-test run dir by default', () => {
    expect(resolveStrategyTestRunsRoot('/out/qa-browser-test/BCIN-8194/runs/r1', {}))
      .toBe('/out/qa-browser-test/BCIN-8194/runs/r1/strategy-test')
  })

  it('honours QA_STRATEGY_TEST_RUNS_ROOT as the escape hatch', () => {
    expect(resolveStrategyTestRunsRoot('/runs/r1', { QA_STRATEGY_TEST_RUNS_ROOT: '/elsewhere/runs' }))
      .toBe('/elsewhere/runs')
  })

  // Absolute either way, or bindStrategyTestRun records a path against repoRoot that mkdir
  // created against cwd — the BCIN-8194 stranding.
  it('returns an absolute path for a relative run dir and for a relative override', () => {
    const fromRunDir = resolveStrategyTestRunsRoot('rel/run', {})
    expect(fromRunDir).toBe(resolve('rel/run', 'strategy-test'))
    const fromOverride = resolveStrategyTestRunsRoot('/r', { QA_STRATEGY_TEST_RUNS_ROOT: 'rel/over' })
    expect(fromOverride).toBe(resolve('rel/over'))
  })

  // resolve('') answers cwd, which would silently scatter strategy-test runs wherever the
  // process happened to start. An empty override must read as "not set".
  it('treats an empty override as unset rather than resolving it to cwd', () => {
    expect(resolveStrategyTestRunsRoot('/runs/r1', { QA_STRATEGY_TEST_RUNS_ROOT: '' }))
      .toBe('/runs/r1/strategy-test')
  })
})

describe('BEGIN_TIMEOUT_MS', () => {
  it('is 30 minutes, matching the timeout the SIGTERM message quotes', () => {
    expect(BEGIN_TIMEOUT_MS).toBe(30 * 60 * 1000)
  })
})

describe('buildBeginArgs', () => {
  it('keys the run on the FEATURE key and passes the repo root and --json', () => {
    expect(buildBeginArgs({ runDir: '/runs/r1', featureKey: 'BCIN-1', repoRoot: '/repo', env: {} }))
      .toEqual(['begin', 'BCIN-1', '--repo-root', '/repo', '--runs-root', '/runs/r1/strategy-test', '--json'])
  })

  it('ALWAYS passes --runs-root, so the child never falls back to its own default', () => {
    // The child's default is the shared flat output/strategy-test/runs tree the fold-in
    // exists to kill. Omitting the flag on any path would reintroduce it.
    for (const env of [{}, { QA_STRATEGY_TEST_RUNS_ROOT: '/elsewhere' }]) {
      expect(buildBeginArgs({ runDir: '/runs/r1', featureKey: 'BCIN-1', repoRoot: '/repo', env }))
        .toContain('--runs-root')
    }
  })

  it('routes --runs-root through resolveStrategyTestRunsRoot, override included', () => {
    const args = buildBeginArgs({ runDir: '/runs/r1', featureKey: 'BCIN-1', repoRoot: '/repo', env: { QA_STRATEGY_TEST_RUNS_ROOT: '/elsewhere/runs' } })
    expect(args[args.indexOf('--runs-root') + 1]).toBe('/elsewhere/runs')
  })

  it('emits an ABSOLUTE runs root even for a relative run dir', () => {
    // The child runs with its own cwd, so a relative runs root would land somewhere else.
    const args = buildBeginArgs({ runDir: 'rel/run', featureKey: 'BCIN-1', repoRoot: '/repo', env: {} })
    const runsRoot = args[args.indexOf('--runs-root') + 1]
    expect(runsRoot).toBe(resolve('rel/run', 'strategy-test'))
    expect(runsRoot.startsWith('/')).toBe(true)
  })
})

describe('interpretBeginResult — success', () => {
  it('returns the run_dir from a well-formed payload', () => {
    const result = { status: 0, stdout: JSON.stringify({ ok: true, run_dir: '/runs/RUN-1' }) }
    expect(interpretBeginResult(result, CTX)).toBe('/runs/RUN-1')
  })

  it('tolerates surrounding whitespace in stdout', () => {
    const result = { status: 0, stdout: `\n${JSON.stringify({ ok: true, run_dir: '/runs/RUN-1' })}\n` }
    expect(interpretBeginResult(result, CTX)).toBe('/runs/RUN-1')
  })
})

describe('interpretBeginResult — failure branch 1: timeout', () => {
  it('reports the timeout and that the child is STILL RUNNING', () => {
    expect(() => interpretBeginResult({ signal: 'SIGTERM', status: null, stdout: '' }, CTX))
      .toThrow(/timed out after 30 minutes.*still running/s)
  })

  it('quotes the command to check status manually', () => {
    expect(() => interpretBeginResult({ signal: 'SIGTERM', status: null, stdout: '' }, CTX))
      .toThrow(new RegExp(`Check status manually: ${HINT.replace(/\//g, '\\/')}`))
  })

  it('wins over the non-zero-status branch — a killed child also has status !== 0', () => {
    // Ordering pin: SIGTERM must be tested BEFORE status, or every timeout would be
    // reported as a generic "begin failed" and the "still running" warning lost.
    expect(() => interpretBeginResult({ signal: 'SIGTERM', status: 143, stderr: 'killed', stdout: '' }, CTX))
      .toThrow(/timed out after 30 minutes/)
  })
})

describe('interpretBeginResult — failure branch 2: non-zero exit', () => {
  it('joins error.message, stderr and stdout into the reported output', () => {
    const result = { status: 1, error: { message: 'spawn EACCES' }, stderr: 'boom', stdout: 'partial' }
    expect(() => interpretBeginResult(result, CTX)).toThrow(/spawn EACCES\nboom\npartial/)
  })

  it('drops empty channels rather than emitting blank lines', () => {
    expect(() => interpretBeginResult({ status: 1, stderr: 'boom', stdout: '' }, CTX))
      .toThrow(/begin failed: boom\n {2}retry:/)
  })

  it('quotes the retry command', () => {
    expect(() => interpretBeginResult({ status: 1, stderr: 'boom', stdout: '' }, CTX))
      .toThrow(new RegExp(`retry: ${HINT.replace(/\//g, '\\/')}`))
  })

  it('treats a null status (spawn never started) as a failure, not a success', () => {
    expect(() => interpretBeginResult({ status: null, error: { message: 'ENOENT' }, stdout: '' }, CTX))
      .toThrow(/begin failed: ENOENT/)
  })
})

describe('interpretBeginResult — failure branch 3: unparseable stdout', () => {
  it('echoes the raw stdout so the operator can see what came back', () => {
    expect(() => interpretBeginResult({ status: 0, stdout: 'not json at all' }, CTX))
      .toThrow(/returned non-JSON output: not json at all/)
  })

  it('rejects empty stdout on a zero exit', () => {
    expect(() => interpretBeginResult({ status: 0, stdout: '' }, CTX)).toThrow(/returned non-JSON output/)
  })
})

describe('interpretBeginResult — failure branch 4: payload missing ok/run_dir', () => {
  it.each([
    ['ok is false', { ok: false, run_dir: '/runs/RUN-1' }],
    ['ok is absent', { run_dir: '/runs/RUN-1' }],
    ['run_dir is absent', { ok: true }],
    ['run_dir is not a string', { ok: true, run_dir: 123 }],
    ['run_dir is null', { ok: true, run_dir: null }],
    ['the payload is a bare JSON null', null],
  ])('rejects when %s', (_label, payload) => {
    const stdout = JSON.stringify(payload)
    // Substring match, not a RegExp: the payloads contain braces and quotes that a
    // hand-built pattern would have to escape.
    expect(() => interpretBeginResult({ status: 0, stdout }, CTX))
      .toThrow(`payload missing ok/run_dir: ${stdout}`)
  })

  it('rejects an EMPTY-STRING run_dir at this boundary — a regression guard, not a live bug', () => {
    // UNREACHABLE from the shipped CLI: `run_dir` is a template literal over a runId that
    // validateRunId (lib/strategy-test/runnerPaths.mjs) has already rejected when empty. So
    // this pins a boundary against a future regression rather than fixing an observed
    // failure.
    //
    // Why the boundary is here and not downstream: a bare type check let '' through, and
    // bindStrategyTestRun (lib/strategy-test/runBinding.mjs:30) resolves a non-absolute path
    // against the repo root BEFORE storing it, so '' became repoRoot -- a real, truthy,
    // existing directory. Both existing empty-string defences then never fired, every
    // downstream truthiness guard passed, stages.init.status was persisted as 'completed'
    // (so re-running Stage 1 could not repair it), and the strategy-test child's real run
    // tree was orphaned. Failure surfaced a stage later as RUN_NOT_ACTIVE naming the
    // checkout root. Rejecting here turns a persisted bad state into a clean, re-runnable
    // failure. Decision: docs/decisions/2026-07-30-six-open-product-questions.md (#450).
    const stdout = JSON.stringify({ ok: true, run_dir: '' })
    expect(() => interpretBeginResult({ status: 0, stdout }, CTX))
      .toThrow(`payload missing ok/run_dir: ${stdout}`)
  })
})
