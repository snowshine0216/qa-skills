import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { parseProbeArgs, probeVerdict } from '../../backtestCutoffProbe.mjs'

const SKILL_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const PROBE = join(SKILL_ROOT, 'scripts', 'backtestCutoffProbe.mjs')

const run = (args, env = {}) => spawnSync(process.execPath, [PROBE, ...args], {
  cwd: SKILL_ROOT,
  encoding: 'utf8',
  timeout: NODE_TIMEOUT_MS,
  env: { ...process.env, ...env },
})

describe('parseProbeArgs', () => {
  it('parses the acceptance invocation from the brief', () => {
    expect(parseProbeArgs(['BCIN-8194', '--as-of', '2026-07-19', '--expect-excluded', 'BCIN-9138,DOC-832']))
      .toEqual({
        featureId: 'BCIN-8194',
        asOf: '2026-07-19',
        excludeDefects: false,
        expectExcluded: ['BCIN-9138', 'DOC-832'],
      })
  })

  it('refuses an invocation with neither switch rather than reporting a vacuous pass', () => {
    expect(() => parseProbeArgs(['BCIN-8194'])).toThrow(/nothing to check/)
    expect(() => parseProbeArgs([])).toThrow(/Usage/)
    expect(() => parseProbeArgs(['BCIN-8194', '--as-of', '2026-07-19', '--wat'])).toThrow(/unknown argument/)
  })
})

describe('probeVerdict', () => {
  const ok = { status: 'ok', excludedKeys: ['BCIN-9138'], includedKeys: ['BCIN-8194'], failures: [] }

  it('fails a run whose tree could not be resolved, rather than passing on zero exclusions', () => {
    const failed = { status: 'failed', excludedKeys: [], includedKeys: [], failures: [{ reason: 'HTTP 401' }] }
    expect(probeVerdict(failed, ['BCIN-9138']).code).toBe(1)
    // The dangerous case: no expectation given AND the fetch failed. Excluding
    // nothing must not read as success.
    expect(probeVerdict(failed, null).code).toBe(1)
  })

  it('fails when the excluded set differs from the expectation in either direction', () => {
    expect(probeVerdict(ok, ['BCIN-9138', 'DOC-832']).code).toBe(1)
    expect(probeVerdict(ok, []).code).toBe(1)
    expect(probeVerdict(ok, ['BCIN-9138']).code).toBe(0)
  })

  it('fails when an excluded key is somehow still in the retained key set', () => {
    const contradictory = { status: 'ok', excludedKeys: ['BCIN-9138'], includedKeys: ['BCIN-9138'], failures: [] }
    expect(probeVerdict(contradictory, ['BCIN-9138']).line).toMatch(/still in the key set/)
  })
})

describe('the main guard actually fires', () => {
  it('exits 2 with usage on a bad invocation', () => {
    const result = run([])
    expect(result.status).toBe(2)
    expect(`${result.stderr}`).toMatch(/Usage/)
  })

  it('exits 1 — not 0 — when Jira is unreachable, so an unrunnable check never reads as a pass', () => {
    // The whole point of a leakage gate is that it cannot pass by doing
    // nothing. Pointed at a closed port the tree cannot be resolved, nothing
    // is excluded, and that MUST be a failure rather than a clean-looking run
    // with an empty exclusion set.
    //
    // A non-empty bogus URL, not an empty one: getJiraConfig merges process.env
    // over the repo's .env, and an EMPTY value falls through to the real
    // credentials — so the obvious spelling of this test silently hits live
    // Jira and passes for the wrong reason.
    const result = run(['BCIN-8194', '--as-of', '2026-07-19'], {
      JIRA_BASE_URL: 'http://127.0.0.1:9',
      JIRA_EMAIL: 'fixture@example.invalid',
      JIRA_API_TOKEN: 'synthetic-fixture-token',
    })
    expect(result.status).toBe(1)
    expect(`${result.stdout}`).toMatch(/FAIL — tree could not be resolved/)
  })
})
