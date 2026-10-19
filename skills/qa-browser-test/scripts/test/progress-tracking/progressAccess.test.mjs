import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { initializeProgressStore, validateCanonicalProgress, checkoutProgressShard, promoteProgressShard } from '../../lib/progress-tracking/progressStore.mjs'
import { materializeProgressSnapshot, readProgress } from '../../lib/progress-tracking/progressRepository.mjs'
import { buildScenarioPrompt, buildScenarioManifest } from '../../lib/scenario-execution/scenarioRunner.mjs'
import { buildPlanAccessContext } from '../../lib/test-plan/planAccessRuntime.mjs'

const unitId = 'scenario-01--Library-Report--authoring'
const manifest = { coverage_contract_version: 2, source_scenarios: [{ id: 'scenario-01', title: 'Report' }],
  execution_units: [{ id: unitId, source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' }],
  checks: [{ check_id: 'check-one', unit_id: unitId, check_kind: 'acceptance', action: 'Open report', expected: 'Report visible' }], dependencies: [] }
const config = { QA_LIBRARY_DEFAULT_URL: 'https://synthetic.example/Library', ...Object.fromEntries([1, 2, 3, 4, 5]
  .flatMap((n) => [[`QA_LANE_${n}_USER`, `ai-admin-${n}`], [`QA_LANE_${n}_PASS`, 'synthetic-store-canary']])) }
const planAccess = buildPlanAccessContext({ config })
const dirs = []
afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })))
function makeRun(policy = undefined) {
  const runDir = mkdtempSync(join(tmpdir(), 'progress-access-'))
  dirs.push(runDir)
  mkdirSync(join(runDir, 'context'))
  const envInfo = { project: 'SYNTHETIC', library_execution_policy: policy, envs: { library: { urls: { default: config.QA_LIBRARY_DEFAULT_URL }, users: {} } } }
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify(envInfo))
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifest))
  return runDir
}

describe('literal plan access repository boundary', () => {
  it('seeds credentials into plan Markdown and snapshots without putting them in JSON context/manifest', async () => {
    const runDir = makeRun()
    await initializeProgressStore(runDir, { planAccess })
    const progress = await readProgress(runDir, { planAccess })
    expect(progress.headerText).toContain('| 1 | https://synthetic.example/Library | ai-admin-1 | synthetic-store-canary | scenario-01 |')
    expect(progress.shards[0].text).toContain('using password synthetic-store-canary.')
    expect(JSON.stringify(progress.parsed)).not.toContain('synthetic-store-canary')
    const scenario = progress.parsed.scenarios[0]
    const prompt = buildScenarioPrompt(scenario, { url: planAccess.library.url }, '', true, runDir, {
      strategyTestRunDir: '/tmp/synthetic-strategy', sessionName: 'qa-synthetic',
      credentials: { path: '/tmp/synthetic/.env', defines: ['QA_LIBRARY_DEFAULT_USER', 'QA_LIBRARY_DEFAULT_PASS'] },
    })
    expect(JSON.stringify(buildScenarioManifest(runDir, scenario, prompt))).not.toContain('synthetic-store-canary')
    const snapshot = await materializeProgressSnapshot(runDir, { planAccess })
    expect(snapshot.bytes).toContain('synthetic-store-canary')
    expect(snapshot.path).toContain(snapshot.sha256)
    for (const path of ['context/environment.json', 'test_progress/manifest.json']) {
      expect(readFileSync(join(runDir, path), 'utf8')).not.toContain('synthetic-store-canary')
    }
  })

})

describe('literal plan compatibility and parity', () => {
  it.each(['user', 'url', 'password'])('rejects a longer %s token containing the configured value', async (kind) => {
    const runDir = makeRun()
    await initializeProgressStore(runDir, { planAccess })
    const path = join(runDir, 'test_progress', 'shards', 'library-01.md')
    const before = readFileSync(path, 'utf8')
    const tokens = { user: ['ai-admin-1', 'ai-admin-10'], url: [config.QA_LIBRARY_DEFAULT_URL, config.QA_LIBRARY_DEFAULT_URL + '/wrong'],
      password: ['synthetic-store-canary', 'synthetic-store-canary-suffix'] }
    writeFileSync(path, before.replace(tokens[kind][0], tokens[kind][1]))
    await expect(validateCanonicalProgress(runDir, { planAccess })).rejects.toMatchObject({ code: 'PROGRESS_UNIT_ACCESS_MISMATCH' })
  })

  it('accepts an existing literal header without policy upgrade or rewriting authored bytes', async () => {
    const runDir = makeRun()
    await initializeProgressStore(runDir, { planAccess })
    const path = join(runDir, 'test_progress', 'header.md')
    const before = readFileSync(path, 'utf8')
    const context = { planAccessOptions: { env: config, root: runDir } }
    expect((await validateCanonicalProgress(runDir, context)).headerText).toBe(before)
    expect(readFileSync(path, 'utf8')).toBe(before)
    writeFileSync(path, before.replace('Parallel execution is mandatory', 'Parallel execution is optional'))
    await expect(validateCanonicalProgress(runDir, context)).rejects.toMatchObject({ code: 'PROGRESS_HEADER_MISMATCH' })
  })

  it('rejects planner removal of the literal lane access step without replacing authored instructions', async () => {
    const runDir = makeRun()
    await initializeProgressStore(runDir, { planAccess })
    const checkout = await checkoutProgressShard(runDir, 'library-01', { actor: 'planner' })
    const original = readFileSync(checkout.stagingPath, 'utf8')
    writeFileSync(checkout.stagingPath, original.replace(/^1\. \[ \] Lane.*\n/m, ''))
    await expect(promoteProgressShard(runDir, checkout, { planAccess })).rejects.toMatchObject({ code: 'PROGRESS_UNIT_ACCESS_MISMATCH' })
    writeFileSync(checkout.stagingPath, original.replace('<natural language instruction — navigate to the fixture and prepare for checks>', 'Open the authored report and keep its chosen filter'))
    await promoteProgressShard(runDir, checkout, { planAccess })
    const progress = await readProgress(runDir, { planAccess })
    expect(progress.shards[0].text).toContain('Open the authored report and keep its chosen filter')
    expect(progress.shards[0].text).toContain('synthetic-store-canary')
  })

  it('resolves planner slots before canonical publication and derived snapshot materialization', async () => {
    const runDir = makeRun()
    await initializeProgressStore(runDir, { planAccess })
    const checkout = await checkoutProgressShard(runDir, 'library-01', { actor: 'planner' })
    const original = readFileSync(checkout.stagingPath, 'utf8')
    writeFileSync(checkout.stagingPath, original.replace('<natural language instruction — navigate to the fixture and prepare for checks>',
      'Open {library.default.url}; sign in as {library.default.user} using password {library.default.password}; keep selected filter'))
    await promoteProgressShard(runDir, checkout, { planAccess })
    const progress = await readProgress(runDir, { planAccess })
    expect(progress.shards[0].text).toContain('Open https://synthetic.example/Library; sign in as ai-admin-1 using password synthetic-store-canary; keep selected filter')
    const snapshot = await materializeProgressSnapshot(runDir, { planAccess })
    expect(snapshot.bytes).not.toContain('{library.default.')
    expect(JSON.stringify(progress.parsed)).not.toContain('synthetic-store-canary')
    expect(readFileSync(join(runDir, 'coverage_execution_manifest.json'), 'utf8')).toBe(JSON.stringify(manifest))
  })

  it('keeps slot expansion within the checkout unit authority', async () => {
    const runDir = makeRun()
    const secondId = 'scenario-02--Library-Report--authoring'
    const second = { ...manifest.execution_units[0], id: secondId, source_scenario_id: 'scenario-02' }
    const twoUnits = { ...manifest, execution_units: [...manifest.execution_units, second],
      checks: [...manifest.checks, { ...manifest.checks[0], check_id: 'check-two', unit_id: secondId }] }
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(twoUnits))
    await initializeProgressStore(runDir, { planAccess })
    const path = join(runDir, 'test_progress/shards/library-01.md')
    const original = readFileSync(path, 'utf8')
    const secondStart = original.indexOf(`<!-- unit: ${secondId} -->`)
    writeFileSync(path, original.slice(0, secondStart) + original.slice(secondStart).replace('prepare for checks>', 'prepare for checks> {library.default.url}'))
    const before = readFileSync(path, 'utf8')
    const checkout = await checkoutProgressShard(runDir, 'library-01', { actor: 'planner', allowedUnitIds: [unitId] })
    await expect(promoteProgressShard(runDir, checkout, { planAccess })).rejects.toMatchObject({ code: 'PROGRESS_EDIT_REJECTED' })
    expect(readFileSync(path, 'utf8')).toBe(before)
  })

  it('blocks unresolved restricted account passwords without publishing a different identity', async () => {
    const runDir = makeRun()
    await initializeProgressStore(runDir, { planAccess })
    const checkout = await checkoutProgressShard(runDir, 'library-01', { actor: 'planner' })
    const original = readFileSync(checkout.stagingPath, 'utf8')
    writeFileSync(checkout.stagingPath, original.replace('<natural language instruction — navigate to the fixture and prepare for checks>',
      'Switch to restricted-reader using password {library.no_read.password}'))
    await expect(promoteProgressShard(runDir, checkout, { planAccess })).rejects.toMatchObject({ code: 'PLAN_ACCESS_SLOT_UNRESOLVED' })
    expect(readFileSync(join(runDir, 'test_progress/shards/library-01.md'), 'utf8')).toBe(original)
    expect(readFileSync(checkout.stagingPath, 'utf8')).toContain('restricted-reader')
  })

  it('rejects unresolved mutable slots already written into canonical shards', async () => {
    const runDir = makeRun()
    await initializeProgressStore(runDir, { planAccess })
    const path = join(runDir, 'test_progress', 'shards', 'library-01.md')
    writeFileSync(path, readFileSync(path, 'utf8').replace('prepare for checks>', 'prepare for checks> {library.default.url}'))
    await expect(validateCanonicalProgress(runDir, { planAccess })).rejects.toMatchObject({ code: 'PROGRESS_UNIT_ACCESS_MISMATCH' })
    await expect(materializeProgressSnapshot(runDir, { planAccess })).rejects.toMatchObject({ code: 'PROGRESS_UNIT_ACCESS_MISMATCH' })
  })

  it('retains strict check identity and historical slot-header compatibility', async () => {
    const runDir = makeRun()
    await initializeProgressStore(runDir, {})
    expect((await readProgress(runDir)).headerText).toContain('## Environment Pool')
    const other = makeRun()
    await initializeProgressStore(other, { planAccess })
    const path = join(other, 'test_progress', 'shards', 'library-01.md')
    writeFileSync(path, readFileSync(path, 'utf8').replace('`check-one`', '`check-altered`'))
    await expect(validateCanonicalProgress(other, { planAccess })).rejects.toMatchObject({ code: 'PROGRESS_UNIT_PARITY_VIOLATION' })
  })
})
