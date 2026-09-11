// skills/qa-browser-test/scripts/test/runShDryRun.test.mjs
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { mkdtempSync, writeFileSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, basename, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../../../..')
const RUN_SH = join(REPO_ROOT, 'skills/qa-browser-test/scripts/run.sh')

// These spawn the real run.sh, which now resolves its output root to the MAIN
// worktree root. Left unsandboxed they would write test runs into the main
// checkout's output/ tree from whichever worktree happened to run them — so
// each test gets its own root via QA_SKILLS_MAIN_ROOT and cleans up one dir.
// (Before the run-scoped layout this test wrote to the worktree's own output/
// and swept it with two rmSync calls; the sandbox subsumes both.)
function sandboxEnv(root) {
  return { ...process.env, QA_SKILLS_MAIN_ROOT: root, QA_LIBRARY_DEFAULT_PASS: 'p' }
}

// A run now lives at <feature>/runs/<minted-run-id>/, so a test cannot name its
// directory in advance — it enumerates the one run the dry run minted.
function soleRunDir(root, feature) {
  const runsRoot = join(root, 'output', 'qa-browser-test', feature, 'runs')
  const entries = readdirSync(runsRoot)
  if (entries.length !== 1) {
    throw new Error(`expected exactly one run under ${runsRoot}, found ${entries.length}: ${entries}`)
  }
  return join(runsRoot, entries[0])
}


// Task 18: --help must advertise the migration verb (pure-bash usage heredoc,
// answered before nvm sourcing — cheap to assert via a real subprocess).
describe('run.sh --help', () => {
  it('lists --reuse-plan-from as fingerprint-gated and ineligible for invalidated runs', () => {
    const result = spawnResilient('bash', [RUN_SH, '--help'], { encoding: 'utf8', timeout: 15000 })
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('--reuse-plan-from <runDir>')
    expect(result.stdout).toMatch(/Invalidated\s+runs are ineligible/)
  })

  it('lists the migrate-run-artifacts verb with its no-options contract', () => {
    const result = spawnResilient('bash', [RUN_SH, '--help'], { encoding: 'utf8', timeout: 15000 })
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('migrate-run-artifacts <runDir>')
    expect(result.stdout).toMatch(/no --force/)
  })

  // Checklist 3 Task 5 (A6): direct serialized lane-auth verb.
  it('lists the ensure-lanes-authed verb', () => {
    const result = spawnResilient('bash', [RUN_SH, '--help'], { encoding: 'utf8', timeout: 15000 })
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('ensure-lanes-authed <runDir>')
  })

  // Checklist 3 Task 6 (A5/A8): deterministic batch-preparation verb.
  it('lists the prep-batch verb with its no-options contract', () => {
    const result = spawnResilient('bash', [RUN_SH, '--help'], { encoding: 'utf8', timeout: 15000 })
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('prep-batch <runDir>')
  })

  it('lists all parent runtime-adapter verbs and their identity/handle flags', () => {
    const result = spawnResilient('bash', [RUN_SH, '--help'], { encoding: 'utf8', timeout: 15000 })
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('record-runtime-binding <runDir>')
    expect(result.stdout).toContain('request-runtime-termination <runDir>')
    expect(result.stdout).toContain('record-runtime-termination <runDir>')
    for (const flag of [
      '--kind', '--unit-id', '--attempt', '--dispatch-id', '--dispatch-digest',
      '--request-digest', '--manifest-path', '--request-index', '--runtime',
      '--task-handle', '--spawned-at', '--bound-at', '--requested-at',
      '--outcome terminated', '--terminated-at',
    ]) expect(result.stdout).toContain(flag)
  })
})

describe('run.sh --dry-run', () => {
  let tmpPlanDir, qaPlan, runId, extraTmpDir, mainRoot

  beforeEach(() => {
    tmpPlanDir = mkdtempSync(join(tmpdir(), 'qabt-runsh-plan-'))
    mainRoot = mkdtempSync(join(tmpdir(), 'qabt-runsh-root-'))
    runId = `test-dry-run-${Date.now()}`
    extraTmpDir = null
    qaPlan = join(tmpPlanDir, 'qa_plan.md')
    writeFileSync(qaPlan, '# QA Plan\n\n## scenario-01: Login (P1)\nCategory: Auth > Login\nSteps:\n1. open\n', 'utf8')
  })

  afterEach(() => {
    rmSync(tmpPlanDir, { recursive: true, force: true })
    rmSync(mainRoot, { recursive: true, force: true })
    if (extraTmpDir) try { rmSync(extraTmpDir, { recursive: true, force: true }) } catch (_) {}
  })

  it('exits 0 and produces no spawn manifest containing WIKI_INJECTED', { timeout: 125000 }, () => {
    const result = spawnResilient('bash', [RUN_SH,
      '--qa-plan', qaPlan,
      '--run-id', runId,
      '--library-url', 'https://lib',
      '--library-user', 'u:p',
      '--dry-run',
      '--skip-confirm',
    ], {
      env: sandboxEnv(mainRoot),
      timeout: 60000,
      encoding: 'utf8',
    })

    expect(result.status).toBe(0)

    const runDir = soleRunDir(mainRoot, runId)
    const manifests = readdirSync(runDir).filter((f) => f.startsWith('spawn_manifest_'))
    for (const m of manifests) {
      const text = readFileSync(join(runDir, m), 'utf8')
      expect(text).not.toContain('WIKI_INJECTED')
    }
  })

  it('accepts the documented named profile override flags', { timeout: 125000 }, () => {
    const result = spawnResilient('bash', [RUN_SH,
      '--qa-plan', qaPlan, '--run-id', runId,
      '--library-url', 'https://lib', '--library-user', 'u:p',
      '--profile-role', 'mobile-test=mobile',
      '--profile-project', 'mobile-test=MicroStrategy Tutorial',
      '--profile-path', 'mobile-test=/not-used/',
      '--profile-url-slot', 'mobile-test=default',
      '--profile-user-slot', 'mobile-test=default',
      '--dry-run', '--skip-confirm',
    ], { env: sandboxEnv(mainRoot), timeout: 60000, encoding: 'utf8' })

    expect(result.status, result.stderr).toBe(0)
    expect(soleRunDir(mainRoot, runId)).toBeTruthy()
  })

  // The run-scoped layout's whole point: a second run of the same feature is a
  // NEW directory, and the first survives. Before this it was the same
  // directory, which is why six hand-made backup dirs exist on disk.
  it('refuses a second run over an unfinalized one instead of overwriting it', { timeout: 245000 }, () => {
    const args = [RUN_SH, '--qa-plan', qaPlan, '--run-id', runId,
      '--library-url', 'https://lib', '--library-user', 'u:p', '--dry-run', '--skip-confirm']
    const opts = { env: sandboxEnv(mainRoot), timeout: 60000, encoding: 'utf8' }

    expect(spawnResilient('bash', args, opts).status).toBe(0)
    const first = soleRunDir(mainRoot, runId)

    const second = spawnResilient('bash', args, opts)
    expect(second.status).not.toBe(0)
    expect(second.stderr).toContain('--resume')
    // Still exactly one run, and it is the original.
    expect(soleRunDir(mainRoot, runId)).toBe(first)
  })

  // B1's verification, run against the real pipeline rather than a fixture. A
  // dry run gets exactly two stages in: init closes, then
  // dependency_classification writes a spawn manifest and run.sh exits 0. So the
  // trace must show one CLOSED stage, one PAUSED stage, and nothing at all for
  // the stages that were never dispatched — which is what distinguishes
  // instrumentation from a hard-coded list of stage names.
  it('writes a stage record per dispatched stage and a per-stage log', { timeout: 185000 }, () => {
    const result = spawnResilient('bash', [RUN_SH,
      '--qa-plan', qaPlan, '--run-id', runId,
      '--library-url', 'https://lib', '--library-user', 'u:p',
      '--dry-run', '--skip-confirm',
    ], { env: sandboxEnv(mainRoot), timeout: 90000, encoding: 'utf8' })

    expect(result.status).toBe(0)
    const runDir = soleRunDir(mainRoot, runId)

    const records = readFileSync(join(runDir, 'trace.jsonl'), 'utf8')
      .split('\n').filter(Boolean).map((line) => JSON.parse(line))
    const opened = records.filter((r) => r.kind === 'stage' && r.lifecycle === 'open').map((r) => r.stage)
    const closed = records.filter((r) => r.kind === 'stage' && r.lifecycle === 'close').map((r) => r.stage)

    expect(opened).toEqual(['init', 'dependency_classification'])
    expect(closed).toEqual(['init'])

    // The paused stage is open with no terminal row — the same shape
    // events.jsonl has for it — and a step record names the manifest, so a
    // reader can tell "waiting for a subagent" from "crashed leaving it open".
    const pause = records.find((r) => r.kind === 'step' && r.name === 'spawn_pause')
    expect(pause).toBeTruthy()
    expect(pause.stage).toBe('dependency_classification')
    expect(pause.reason).toContain('spawn_manifest_dep_classifier.json')

    // init declared context/environment.json and really wrote it.
    const declared = records.find((r) => r.kind === 'io' && r.direction === 'out' && r.path.endsWith('environment.json'))
    expect(declared).toMatchObject({ stage: 'init', declared: true, present: true })

    // Every stage record joins events.jsonl on <stage>::<attempt> — that join is
    // what the completeness gate is built on, so a mismatch here is silent
    // everywhere else.
    const lifecycleKeys = new Set(readFileSync(join(runDir, 'events.jsonl'), 'utf8')
      .split('\n').filter(Boolean).map((line) => JSON.parse(line))
      .filter((event) => event.kind === 'start')
      .map((event) => `${event.stage}::${event.attempt}`))
    for (const record of records.filter((r) => r.kind === 'stage')) {
      expect(lifecycleKeys).toContain(`${record.stage}::${record.attempt}`)
    }

    const logs = readdirSync(join(runDir, 'logs'))
    expect(logs.length).toBeGreaterThan(0)
    expect(logs).toContain('init-r1.log')
    expect(readFileSync(join(runDir, 'logs', 'init-r1.log'), 'utf8').length).toBeGreaterThan(0)
  })

  it('derives run ID from Jira key in filename when parent dir has no key', { timeout: 125000 }, () => {
    runId = `BCFR-${Date.now()}`
    const planFile = join(tmpPlanDir, `${runId}-qa-plan.md`)
    writeFileSync(planFile, '# QA Plan\n\n## scenario-01: Login (P1)\nCategory: Auth > Login\nSteps:\n1. open\n', 'utf8')

    const result = spawnResilient('bash', [RUN_SH,
      '--qa-plan', planFile,
      '--library-url', 'https://lib',
      '--library-user', 'u:p',
      '--dry-run',
      '--skip-confirm',
    ], {
      env: sandboxEnv(mainRoot),
      timeout: 60000,
      encoding: 'utf8',
    })

    expect(result.status).toBe(0)
    expect(result.stdout).toContain(`qa-browser-test: ${runId}`)
  })

  it('falls back to parent directory name when filename has no Jira key', { timeout: 125000 }, () => {
    // qa_plan_final.md has no Jira key in its name → parent dir name used
    // mkdtempSync gives an atomic, unique dir; qabt- prefix guarantees no Jira-key match
    extraTmpDir = mkdtempSync(join(tmpdir(), 'qabt-'))
    runId = basename(extraTmpDir)
    const planFile = join(extraTmpDir, 'qa_plan_final.md')
    writeFileSync(planFile, '# QA Plan\n\n## scenario-01: Login (P1)\nCategory: Auth > Login\nSteps:\n1. open\n', 'utf8')

    const result = spawnResilient('bash', [RUN_SH,
      '--qa-plan', planFile,
      '--library-url', 'https://lib',
      '--library-user', 'u:p',
      '--dry-run',
      '--skip-confirm',
    ], {
      env: sandboxEnv(mainRoot),
      timeout: 60000,
      encoding: 'utf8',
    })

    expect(result.status).toBe(0)
    expect(result.stdout).toContain(`qa-browser-test: ${runId}`)
  })
})
