import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'

const RUN_STAGE = new URL('../lib/pipeline/runStage.mjs', import.meta.url).pathname
const MATRIX_FIXTURE = new URL('./fixtures/subObjectV1/matrix.json', import.meta.url).pathname

const MINIMAL_SEED = {
  dashboards: [{ name: 'DSH_A', purpose: 'p', creation_spec: { steps: ['s1', 's2'] } }],
  personal_views: [{ name: 'PV_A', owner: 'mstr1', source_dashboard: 'DSH_A' }],
  creation_invariants: { object_ids: 'not pinned' },
}

const MINIMAL_QA_PLAN = `# X-1 QA Plan

## Scenario 1 — open dashboard (P1)
1. Open DSH_A
2. Verify
`

function setupRunDir() {
  const runDir = mkdtempSync(join(tmpdir(), 'seed-ingest-'))
  return runDir
}

function writeQaPlan(runDir) {
  const planPath = join(runDir, 'qa_plan.md')
  writeFileSync(planPath, MINIMAL_QA_PLAN)
  return planPath
}

function writeSeed(runDir, obj = MINIMAL_SEED) {
  const seedPath = join(runDir, 'seed.json')
  writeFileSync(seedPath, JSON.stringify(obj))
  return seedPath
}

// Every spawn here reaches the child through runInitStage, a module-level helper
// — lib/spawnTimeoutBudget.mjs's documented limit #1, so the gate credits none of
// them and the budgets below are hand-derived rather than gate-enforced.
//
// Measured, not guessed: this child ran 0.7s median / 1.4s max IDLE, and
// 1.9s median / 6.5s p90 / 13.6s max under three concurrent full-suite runs — the
// slowest unbounded child in the repo. 30000 leaves >2x headroom over that
// measured tail (no sample of 417 exceeded 15s), so only a genuinely wedged child
// trips it. Bounding is the point: an unbounded slow child surfaces as a vitest
// testTimeout naming the TEST, while a bound surfaces as ETIMEDOUT naming the
// SPAWN — and spawnResilient then gives the transient one a retry.
//
// Comments go ABOVE the declaration: numericConstants() anchors on `\s*$`, so a
// trailing `// why` makes the value unresolvable and the gate silently falls back
// to its 30000 default.
const SPAWN_TIMEOUT_MS = 30000
// 1 x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS
const ONE_SPAWN_BUDGET_MS = 60000
// 2 x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS
const TWO_SPAWN_BUDGET_MS = 120000

function runInitStage(runDir, args) {
  return spawnResilient(process.execPath, [RUN_STAGE, 'init', runDir, ...args], {
    encoding: 'utf8',
    timeout: SPAWN_TIMEOUT_MS,
    env: {
      ...process.env,
      QA_BROWSER_ENVS_JSON: JSON.stringify({ library: { urls: { default: 'http://x' }, users: { default: { user: 'a', pass_env: 'X' } } } }),
      QA_STRATEGY_TEST_RUNS_ROOT: join(runDir, 'strategy-runs'),
    },
  })
}

describe('Stage 1 seed ingestion', () => {
  let runDir
  beforeEach(() => { runDir = setupRunDir() })
  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  it('copies the seed verbatim and writes a normalized sibling', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const planPath = writeQaPlan(runDir)
    const seedPath = writeSeed(runDir)
    const r = runInitStage(runDir, ['--qa-plan', planPath, '--objects-to-create', seedPath])
    expect(r.status, r.stderr).toBe(0)
    expect(existsSync(join(runDir, 'objects_to_create.seed.json'))).toBe(true)
    expect(existsSync(join(runDir, 'objects_to_create.seed.normalized.json'))).toBe(true)
    const verbatim = JSON.parse(readFileSync(join(runDir, 'objects_to_create.seed.json'), 'utf8'))
    expect(verbatim).toEqual(MINIMAL_SEED)
    const normalized = JSON.parse(readFileSync(join(runDir, 'objects_to_create.seed.normalized.json'), 'utf8'))
    expect(normalized.strategy_objects).toHaveLength(2)
    expect(normalized.strategy_objects.map(o => o.name).sort()).toEqual(['DSH_A', 'PV_A'])
    expect(normalized.seed_metadata.creation_invariants).toEqual({ object_ids: 'not pinned' })
  })

  it('records inputs.objects_to_create_seed in task.json', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const planPath = writeQaPlan(runDir)
    const seedPath = writeSeed(runDir)
    runInitStage(runDir, ['--qa-plan', planPath, '--objects-to-create', seedPath])
    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.inputs?.objects_to_create_seed).toBe('objects_to_create.seed.json')
  })

  it('fails fast on malformed seed JSON', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const planPath = writeQaPlan(runDir)
    const seedPath = join(runDir, 'bad.json')
    writeFileSync(seedPath, '{not valid json')
    const r = runInitStage(runDir, ['--qa-plan', planPath, '--objects-to-create', seedPath])
    expect(r.status).not.toBe(0)
    expect(r.stderr + r.stdout).toMatch(/seed.*parse|invalid.*json/i)
  })

  it('fails when seed JSON is null (non-object top level)', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const planPath = writeQaPlan(runDir)
    const seedPath = join(runDir, 'null.json')
    writeFileSync(seedPath, 'null')
    const r = runInitStage(runDir, ['--qa-plan', planPath, '--objects-to-create', seedPath])
    expect(r.status).not.toBe(0)
    expect(r.stderr + r.stdout).toMatch(/must be a JSON object/i)
  })

  it('fails when seed JSON is an array (non-object top level)', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const planPath = writeQaPlan(runDir)
    const seedPath = join(runDir, 'array.json')
    writeFileSync(seedPath, '[]')
    const r = runInitStage(runDir, ['--qa-plan', planPath, '--objects-to-create', seedPath])
    expect(r.status).not.toBe(0)
    expect(r.stderr + r.stdout).toMatch(/must be a JSON object/i)
  })

  it('fails when no recognized top-level array is non-empty', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const planPath = writeQaPlan(runDir)
    const seedPath = writeSeed(runDir, { foo: 'bar' })
    const r = runInitStage(runDir, ['--qa-plan', planPath, '--objects-to-create', seedPath])
    expect(r.status).not.toBe(0)
    expect(r.stderr + r.stdout).toMatch(/recognized.*(dashboards|personal_views|standalone_files|strategy_objects)/i)
  })

  it('errors when --objects-to-create is re-passed on resume with a different path', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    const planPath = writeQaPlan(runDir)
    const seedPath = writeSeed(runDir)
    expect(runInitStage(runDir, ['--qa-plan', planPath, '--objects-to-create', seedPath]).status).toBe(0)
    const seedPath2 = join(runDir, 'seed2.json')
    writeFileSync(seedPath2, JSON.stringify({ dashboards: [{ name: 'DSH_B' }] }))
    const r = runInitStage(runDir, ['--qa-plan', planPath, '--objects-to-create', seedPath2])
    expect(r.status).not.toBe(0)
    expect(r.stderr + r.stdout).toMatch(/seed already locked/i)
  })

  it('runs normally when --objects-to-create is omitted (no seed files created)', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const planPath = writeQaPlan(runDir)
    const r = runInitStage(runDir, ['--qa-plan', planPath])
    expect(r.status, r.stderr).toBe(0)
    expect(existsSync(join(runDir, 'objects_to_create.seed.json'))).toBe(false)
    expect(existsSync(join(runDir, 'objects_to_create.seed.normalized.json'))).toBe(false)
  })
})

describe('Stage 1 accepts a sub-object-v1 matrix seed', () => {
  let runDir
  beforeEach(() => { runDir = setupRunDir() })
  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  it('does not reject the matrix file and writes a normalized sidecar preserving objects', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const planPath = writeQaPlan(runDir)
    const r = runInitStage(runDir, ['--qa-plan', planPath, '--objects-to-create', MATRIX_FIXTURE])
    expect(r.status, r.stderr).toBe(0)
    expect(existsSync(join(runDir, 'objects_to_create.seed.json'))).toBe(true)
    const normalized = JSON.parse(readFileSync(join(runDir, 'objects_to_create.seed.normalized.json'), 'utf8'))
    expect(normalized.schema_version).toBe('sub-object-v1')
    expect(normalized.objects).toHaveLength(102)
    expect(normalized.chapters).toHaveLength(8)
  })
})

describe('Stage 1 resume re-normalizes a missing/corrupt normalized sidecar', () => {
  let runDir
  beforeEach(() => { runDir = setupRunDir() })
  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  it('rebuilds objects_to_create.seed.normalized.json from the locked seed', { timeout: TWO_SPAWN_BUDGET_MS }, () => {
    const planPath = writeQaPlan(runDir)
    expect(runInitStage(runDir, ['--qa-plan', planPath, '--objects-to-create', MATRIX_FIXTURE]).status).toBe(0)
    // simulate a lost/corrupt sidecar
    writeFileSync(join(runDir, 'objects_to_create.seed.normalized.json'), '{ corrupt')
    const r = runInitStage(runDir, ['--qa-plan', planPath, '--objects-to-create', MATRIX_FIXTURE])
    expect(r.status, r.stderr).toBe(0)
    const normalized = JSON.parse(readFileSync(join(runDir, 'objects_to_create.seed.normalized.json'), 'utf8'))
    expect(normalized.objects).toHaveLength(102)
  })
})
