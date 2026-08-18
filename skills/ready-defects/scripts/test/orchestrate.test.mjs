import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { execSync } from 'node:child_process'
import { mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BASH_TIMEOUT_MS, SMALL_BINARY_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SCRIPT_DIR = join(__dirname, '..')
const ORCHESTRATE = join(SCRIPT_DIR, 'orchestrate.sh')
const REPO_ROOT = execSync('git rev-parse --show-toplevel', { encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS }).trim()

const runOrchestrate = (args = '', env = {}) => {
  const e = {
    ...process.env,
    QA_SKILLS_MAIN_ROOT: REPO_ROOT,
    JIRA_BASE_URL: 'http://fake-jira.test',
    JIRA_EMAIL: 'test@example.com',
    JIRA_API_TOKEN: 'fake-token',
    ...env,
  }
  try {
    const out = execSync(`bash ${ORCHESTRATE} ${args}`, { encoding: 'utf8', env: e, timeout: BASH_TIMEOUT_MS })
    return { stdout: out, exitCode: 0 }
  } catch (err) {
    return { stdout: err.stdout ?? '', stderr: err.stderr ?? '', exitCode: err.status ?? 1 }
  }
}

describe('orchestrate.sh — PHASE0_USE_EXISTING', () => {
  const RUN_KEY = 'test-use-existing-ready'
  const RUN_DIR = join(REPO_ROOT, 'output', 'ready-defects', RUN_KEY)

  beforeEach(() => {
    mkdirSync(join(RUN_DIR, 'context', 'spawn_results'), { recursive: true })
    mkdirSync(join(RUN_DIR, 'archive'), { recursive: true })
    writeFileSync(join(RUN_DIR, `${RUN_KEY}_AGGREGATE_REPORT.md`), '# Report\n')
  })

  afterEach(() => rmSync(RUN_DIR, { recursive: true, force: true }))

  it('exits 0 and emits PHASE0_USE_EXISTING when aggregate report exists and use_existing mode', () => {
    const { stdout, exitCode } = runOrchestrate(`use_existing --run-key ${RUN_KEY}`)
    expect(exitCode).toBe(0)
    expect(stdout).toContain('PHASE0_USE_EXISTING')
  }, 65000)
})

describe('orchestrate.sh — full 4-phase stub run (all cached)', () => {
  const RUN_KEY = 'test-stub-all-cached'
  const RUN_DIR = join(REPO_ROOT, 'output', 'ready-defects', RUN_KEY)

  beforeEach(() => {
    mkdirSync(join(RUN_DIR, 'context', 'spawn_results'), { recursive: true })
    mkdirSync(join(RUN_DIR, 'archive'), { recursive: true })
    // Pre-populate defect_state_matrix with all use_existing — no spawn needed
    const matrix = { defects: [] }
    writeFileSync(join(RUN_DIR, 'context', 'defect_state_matrix.json'), JSON.stringify(matrix))
  })

  afterEach(() => rmSync(RUN_DIR, { recursive: true, force: true }))

  it('completes all 4 phases and creates aggregate report', () => {
    const { stdout, exitCode } = runOrchestrate(
      `generate_from_cache --run-key ${RUN_KEY}`,
      { SELECTED_MODE: 'generate_from_cache' },
    )
    expect(exitCode).toBe(0)
    expect(stdout).toContain('PHASE0_DONE')
    expect(stdout).toContain('PHASE1_USING_CACHED_MATRIX')
    expect(stdout).toContain('PHASE2_DONE')
    // Phase 3 skips notification when FEISHU_CHAT_ID is not set
    expect(stdout).toContain('PHASE3_NOTIFICATION_SKIPPED')
    expect(existsSync(join(RUN_DIR, `${RUN_KEY}_AGGREGATE_REPORT.md`))).toBe(true)
  }, 65000)

  it('writes task.json with overall_status=completed after all phases', () => {
    runOrchestrate(`generate_from_cache --run-key ${RUN_KEY}`, { SELECTED_MODE: 'generate_from_cache' })
    const task = JSON.parse(readFileSync(join(RUN_DIR, 'task.json'), 'utf8'))
    expect(task.overall_status).toBe('completed')
    expect(task.run_key).toBe(RUN_KEY)
  }, 65000)

  it('sets notification_status=skipped when FEISHU_CHAT_ID is not set', () => {
    runOrchestrate(`generate_from_cache --run-key ${RUN_KEY}`, { SELECTED_MODE: 'generate_from_cache' })
    const task = JSON.parse(readFileSync(join(RUN_DIR, 'task.json'), 'utf8'))
    expect(task.notification_status).toBe('skipped')
  }, 65000)
})

describe('orchestrate.sh — PHASE0_USE_EXISTING with SPAWN_BRIDGE=orchestrator', () => {
  // When SPAWN_BRIDGE=orchestrator and an existing report is present, the
  // orchestrator exits at phase0 without reaching the spawn path. This is the
  // safe re-entrant behavior: a parent orchestrator that already delegated work
  // won't re-run or re-spawn when it sees the report already exists.
  const RUN_KEY = 'test-orch-bridge-ue'
  const RUN_DIR = join(REPO_ROOT, 'output', 'ready-defects', RUN_KEY)

  beforeEach(() => {
    mkdirSync(join(RUN_DIR, 'context', 'spawn_results'), { recursive: true })
    mkdirSync(join(RUN_DIR, 'archive'), { recursive: true })
    writeFileSync(join(RUN_DIR, `${RUN_KEY}_AGGREGATE_REPORT.md`), '# Report\n')
  })

  afterEach(() => rmSync(RUN_DIR, { recursive: true, force: true }))

  it('exits 0 at phase0 and never reaches phase2/phase3 when report exists', () => {
    const { stdout, exitCode } = runOrchestrate(
      `use_existing --run-key ${RUN_KEY}`,
      { SPAWN_BRIDGE: 'orchestrator' },
    )
    expect(exitCode).toBe(0)
    expect(stdout).toContain('PHASE0_USE_EXISTING')
    expect(stdout).not.toContain('PHASE2_DONE')
    expect(stdout).not.toContain('PHASE3_DONE')
  }, 65000)
})
