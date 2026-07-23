// skills/qa-browser-test/scripts/test/runShDryRun.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, basename, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../../../..')
const RUN_SH = join(REPO_ROOT, 'skills/qa-browser-test/scripts/run.sh')
const RUNS_ROOT = join(REPO_ROOT, 'output', 'qa-browser-test')
const STRATEGY_RUNS_ROOT = join(REPO_ROOT, 'output', 'strategy-test', 'runs')


// Task 18: --help must advertise the migration verb (pure-bash usage heredoc,
// answered before nvm sourcing — cheap to assert via a real subprocess).
describe('run.sh --help', () => {
  it('lists the migrate-run-artifacts verb with its no-options contract', () => {
    const result = spawnSync('bash', [RUN_SH, '--help'], { encoding: 'utf8', timeout: 15000 })
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('migrate-run-artifacts <runDir>')
    expect(result.stdout).toMatch(/no --force/)
  })

  // Checklist 3 Task 5 (A6): direct serialized lane-auth verb.
  it('lists the ensure-lanes-authed verb', () => {
    const result = spawnSync('bash', [RUN_SH, '--help'], { encoding: 'utf8', timeout: 15000 })
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('ensure-lanes-authed <runDir>')
  })

  // Checklist 3 Task 6 (A5/A8): deterministic batch-preparation verb.
  it('lists the prep-batch verb with its no-options contract', () => {
    const result = spawnSync('bash', [RUN_SH, '--help'], { encoding: 'utf8', timeout: 15000 })
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('prep-batch <runDir>')
  })
})

describe('run.sh --dry-run', () => {
  let tmpPlanDir, qaPlan, runId, extraTmpDir

  beforeEach(() => {
    tmpPlanDir = mkdtempSync(join(tmpdir(), 'qabt-runsh-plan-'))
    runId = `test-dry-run-${Date.now()}`
    extraTmpDir = null
    qaPlan = join(tmpPlanDir, 'qa_plan.md')
    writeFileSync(qaPlan, '# QA Plan\n\n## scenario-01: Login (P1)\nCategory: Auth > Login\nSteps:\n1. open\n', 'utf8')
  })

  afterEach(() => {
    rmSync(tmpPlanDir, { recursive: true, force: true })
    if (extraTmpDir) try { rmSync(extraTmpDir, { recursive: true, force: true }) } catch (_) {}
    try { rmSync(join(RUNS_ROOT, runId), { recursive: true, force: true }) } catch (_) {}
    try { rmSync(join(STRATEGY_RUNS_ROOT, runId), { recursive: true, force: true }) } catch (_) {}
  })

  it('exits 0 and produces no spawn manifest containing WIKI_INJECTED', { timeout: 90_000 }, () => {
    const result = spawnSync('bash', [RUN_SH,
      '--qa-plan', qaPlan,
      '--run-id', runId,
      '--library-url', 'https://lib',
      '--library-user', 'u:p',
      '--dry-run',
      '--skip-confirm',
    ], {
      env: {
        ...process.env,
        QA_LIBRARY_DEFAULT_PASS: 'p',
      },
      timeout: 60000,
      encoding: 'utf8',
    })

    expect(result.status).toBe(0)

    const runDir = join(RUNS_ROOT, runId)
    const manifests = readdirSync(runDir).filter((f) => f.startsWith('spawn_manifest_'))
    for (const m of manifests) {
      const text = readFileSync(join(runDir, m), 'utf8')
      expect(text).not.toContain('WIKI_INJECTED')
    }
  })

  it('derives run ID from Jira key in filename when parent dir has no key', { timeout: 90_000 }, () => {
    runId = `BCFR-${Date.now()}`
    const planFile = join(tmpPlanDir, `${runId}-qa-plan.md`)
    writeFileSync(planFile, '# QA Plan\n\n## scenario-01: Login (P1)\nCategory: Auth > Login\nSteps:\n1. open\n', 'utf8')

    const result = spawnSync('bash', [RUN_SH,
      '--qa-plan', planFile,
      '--library-url', 'https://lib',
      '--library-user', 'u:p',
      '--dry-run',
      '--skip-confirm',
    ], {
      env: {
        ...process.env,
        QA_LIBRARY_DEFAULT_PASS: 'p',
      },
      timeout: 60000,
      encoding: 'utf8',
    })

    expect(result.status).toBe(0)
    expect(result.stdout).toContain(`qa-browser-test: ${runId}`)
  })

  it('falls back to parent directory name when filename has no Jira key', { timeout: 90_000 }, () => {
    // qa_plan_final.md has no Jira key in its name → parent dir name used
    // mkdtempSync gives an atomic, unique dir; qabt- prefix guarantees no Jira-key match
    extraTmpDir = mkdtempSync(join(tmpdir(), 'qabt-'))
    runId = basename(extraTmpDir)
    const planFile = join(extraTmpDir, 'qa_plan_final.md')
    writeFileSync(planFile, '# QA Plan\n\n## scenario-01: Login (P1)\nCategory: Auth > Login\nSteps:\n1. open\n', 'utf8')

    const result = spawnSync('bash', [RUN_SH,
      '--qa-plan', planFile,
      '--library-url', 'https://lib',
      '--library-user', 'u:p',
      '--dry-run',
      '--skip-confirm',
    ], {
      env: {
        ...process.env,
        QA_LIBRARY_DEFAULT_PASS: 'p',
      },
      timeout: 60000,
      encoding: 'utf8',
    })

    expect(result.status).toBe(0)
    expect(result.stdout).toContain(`qa-browser-test: ${runId}`)
  })
})
