// Subprocess smoke tests for the bash-facing CLI (CLAUDE.md: never mock the
// module under test — drive the real main guard and assert the real exit code,
// because run.sh branches on exactly these codes).
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnResilient } from '../../../test-support/spawnResilient.mjs'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, existsSync, realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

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
// 2 x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS
const TWO_SPAWN_BUDGET_MS = 120000

const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'cli', 'resolveRunDir.mjs')
const SKILL = 'qa-plan-orchestrator'
const FEATURE = 'BCIN-8194'

let mainRoot
let runsRoot

function run(args, env = {}) {
  const result = spawnResilient(process.execPath, [CLI, ...args], {
    timeout: SPAWN_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, QA_SKILLS_MAIN_ROOT: mainRoot, ...env },
  })
  return { code: result.status, stdout: result.stdout.trim(), stderr: result.stderr.trim() }
}

function seedRun(runId, runJson) {
  const dir = join(runsRoot, runId)
  mkdirSync(dir, { recursive: true })
  if (runJson !== undefined) writeFileSync(join(dir, 'run.json'), JSON.stringify(runJson))
  return dir
}

beforeEach(() => {
  mainRoot = realpathSync(mkdtempSync(join(tmpdir(), 'run-trace-cli-')))
  runsRoot = join(mainRoot, 'output', SKILL, FEATURE, 'runs')
})

afterEach(() => {
  rmSync(mainRoot, { recursive: true, force: true })
})

describe('resolveRunDir CLI', () => {
  it('prints ONLY the run dir on stdout, so $(...) capture is clean', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const { code, stdout } = run(['--skill', SKILL, '--feature', FEATURE])
    expect(code).toBe(0)
    expect(stdout.split('\n')).toHaveLength(1)
    expect(stdout.startsWith(runsRoot)).toBe(true)
    expect(existsSync(stdout)).toBe(true)
  })

  it('mints a SECOND distinct dir once the first run is finalized', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    const first = run(['--skill', SKILL, '--feature', FEATURE]).stdout
    writeFileSync(join(first, 'run.json'), JSON.stringify({ finalized_at: '2026-07-24T13:23:42Z' }))
    const second = run(['--skill', SKILL, '--feature', FEATURE]).stdout
    expect(second).not.toBe(first)
  })

  it('exits 3 with the exact resume command when a fresh start would fork an unfinalized run', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    run(['--skill', SKILL, '--feature', FEATURE])
    const { code, stdout, stderr } = run(['--skill', SKILL, '--feature', FEATURE])
    expect(code).toBe(3)
    expect(stdout).toBe('')
    expect(stderr).toContain(`bash skills/${SKILL}/scripts/run.sh ${FEATURE} --resume`)
  })

  it('--resume reuses the in-flight run', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    const first = run(['--skill', SKILL, '--feature', FEATURE]).stdout
    const resumed = run(['--skill', SKILL, '--feature', FEATURE, '--resume'])
    expect(resumed.code).toBe(0)
    expect(resumed.stdout).toBe(first)
  })

  it('--resume exits 3 saying "nothing to resume" when every run is finalized', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    seedRun('20260101T000000Z-aaaa0000', { finalized_at: '2026-01-01T01:00:00Z' })
    const { code, stderr } = run(['--skill', SKILL, '--feature', FEATURE, '--resume'])
    expect(code).toBe(3)
    expect(stderr.toLowerCase()).toContain('nothing to resume')
  })

  it('--resume exits 3 and LISTS BOTH when two runs are unfinalized', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    seedRun('20260101T000000Z-aaaa0000', { finalized_at: null })
    seedRun('20260202T000000Z-bbbb1111', { finalized_at: null })
    const { code, stderr } = run(['--skill', SKILL, '--feature', FEATURE, '--resume'])
    expect(code).toBe(3)
    expect(stderr).toContain('20260101T000000Z-aaaa0000')
    expect(stderr).toContain('20260202T000000Z-bbbb1111')
    expect(stderr).toContain('--run-id')
  })

  it('--run-id disambiguates the two', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    seedRun('20260101T000000Z-aaaa0000', { finalized_at: null })
    seedRun('20260202T000000Z-bbbb1111', { finalized_at: null })
    const { code, stdout } = run(['--skill', SKILL, '--feature', FEATURE, '--resume', '--run-id', '20260202T000000Z-bbbb1111'])
    expect(code).toBe(0)
    expect(stdout).toBe(join(runsRoot, '20260202T000000Z-bbbb1111'))
  })

  it('--latest follows the pointer and never mints', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    seedRun('20260101T000000Z-aaaa0000', { finalized_at: '2026-01-01T01:00:00Z' })
    writeFileSync(join(mainRoot, 'output', SKILL, FEATURE, 'latest'), '20260101T000000Z-aaaa0000\n')
    const { code, stdout } = run(['--skill', SKILL, '--feature', FEATURE, '--latest'])
    expect(code).toBe(0)
    expect(stdout).toBe(join(runsRoot, '20260101T000000Z-aaaa0000'))
  })

  it('--latest exits 3 when the feature has no run at all', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const { code, stderr } = run(['--skill', SKILL, '--feature', 'BCIN-0000', '--latest'])
    expect(code).toBe(3)
    expect(stderr).toContain('NO_RUN_FOUND')
  })

  it('honours the override env var it is told to read', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const explicit = join(mainRoot, 'explicit-run')
    const { code, stdout } = run(
      ['--skill', SKILL, '--feature', FEATURE, '--override-env', 'FQPO_RUN_DIR'],
      { FQPO_RUN_DIR: explicit },
    )
    expect(code).toBe(0)
    expect(stdout).toBe(explicit)
  })

  it('exits 2 on a usage error, distinct from a refusal', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    expect(run(['--skill', SKILL]).code).toBe(2)
    expect(run(['--bogus']).code).toBe(2)
  })
})
