// skills/qa-browser-test/scripts/test/pipeline/strategyTestBegin.test.mjs
// The four ways `strategy-test-run begin` can fail Stage 1, pinned against the pure
// classifier rather than against a spawned child — the classification is the part
// that has to be right, and it is unreachable from a subprocess test that can only
// arrange one failure mode (a non-zero exit).
import { describe, it, expect } from 'vitest'
import { resolve } from 'node:path'
import { BEGIN_TIMEOUT_MS, buildBeginArgs, interpretBeginResult } from '../../lib/pipeline/strategyTestBegin.mjs'

const CTX = { stCli: '/repo/bin/strategy-test-run', args: ['begin', 'RUN-1', '--json'] }
const HINT = '/repo/bin/strategy-test-run begin RUN-1 --json'

describe('BEGIN_TIMEOUT_MS', () => {
  it('is 30 minutes, matching the timeout the SIGTERM message quotes', () => {
    expect(BEGIN_TIMEOUT_MS).toBe(30 * 60 * 1000)
  })
})

describe('buildBeginArgs', () => {
  it('always passes the run id, the repo root and --json', () => {
    expect(buildBeginArgs({ runId: 'BCIN-1', repoRoot: '/repo' }))
      .toEqual(['begin', 'BCIN-1', '--repo-root', '/repo', '--json'])
  })

  it('omits --runs-root entirely when no runs root is supplied', () => {
    for (const runsRoot of [undefined, null, '']) {
      expect(buildBeginArgs({ runId: 'BCIN-1', repoRoot: '/repo', runsRoot })).not.toContain('--runs-root')
    }
  })

  it('appends --runs-root RESOLVED to an absolute path', () => {
    // The child runs with its own cwd, so a relative runs root would land somewhere
    // else entirely.
    const args = buildBeginArgs({ runId: 'BCIN-1', repoRoot: '/repo', runsRoot: 'relative/runs' })
    expect(args.slice(-2)).toEqual(['--runs-root', resolve('relative/runs')])
    expect(args.at(-1).startsWith('/')).toBe(true)
  })

  it('leaves an already-absolute runs root untouched', () => {
    expect(buildBeginArgs({ runId: 'BCIN-1', repoRoot: '/repo', runsRoot: '/abs/runs' }).at(-1)).toBe('/abs/runs')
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

  it('accepts an EMPTY-STRING run_dir, because the guard is a type check', () => {
    // Documented, not endorsed: '' is a string, so it passes. bindStrategyTestRun
    // resolves it against repoRoot, and assertStrategyTestRunUsable is the boundary
    // that would then reject it. Changing this here is a behavior change, not a fix.
    expect(interpretBeginResult({ status: 0, stdout: JSON.stringify({ ok: true, run_dir: '' }) }, CTX)).toBe('')
  })
})
