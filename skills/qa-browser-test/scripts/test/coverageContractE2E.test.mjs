// Task 10 — end-to-end proof of the coverage-contract v2 pipeline (ADR 0024) on an
// inline fixture: source parse -> Stage-2 fixture binding -> immutable manifest ->
// v2 Markdown projection -> structural gate -> per-check journal -> resume/redispatch
// -> failure-triggered expansion -> strict-precedence status aggregation -> v1
// isolation. Every function this file calls is a REAL Tasks 1-9 export, driven
// against a real temp run dir where the production shape requires disk I/O
// (coverage_execution_manifest.json / test_progress.md / scenarios/<id>/check_journal.json)
// and via direct composition where the function under test is already pure.
//
// Fixture: fixtures/coverage-contract-v2/{inline_qa_plan.md,objects_to_create.json} —
// 3 scenarios, 2 browser surfaces (Library-Report, BIWeb-Dashboard), 1 non-browser row
// (Workstation-Report, scenario-01), a duplicate Iterates declaration (scenario-01's
// trailing "Date"), a reusable fixture (QA-MetricType-Report) covering
// Date/String/Char shared by scenario-01 AND scenario-02 (so their two secondary
// Library-Report/consumption units land in ONE fixture group), and 3
// requires_artifact typed dependencies (one per scenario's authoring->consumption
// edge).
import { describe, it, expect, beforeAll } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

import { parseQaPlan } from '../lib/test-plan/parseQaPlan.mjs'
import { parseTestProgress, reconcileScenariosWithTask } from '../lib/progress-tracking/parseTestProgress.mjs'
import { buildTestPlanPromptV2 } from '../lib/test-plan/testPlanBuilder.mjs'
import { validateFixtureCoverage } from '../lib/coverage-contract/fixtureCoverage.mjs'
import { buildManifest } from '../lib/coverage-contract/manifestBuilder.mjs'
import { freezeManifest } from '../lib/coverage-contract/manifestFreeze.mjs'
import { validateProjection } from '../lib/coverage-contract/coverageValidator.mjs'
import { activateAfterFailure } from '../lib/coverage-contract/scheduler.mjs'
import { aggregateStatus } from '../lib/coverage-contract/statusAggregate.mjs'
import { deriveCheckResults } from '../lib/coverage-contract/checkResult.mjs'
import { latestEventForCheck } from '../lib/coverage-contract/checkJournal.mjs'
import { planCheckResume, firstIncompleteCheck } from '../lib/scenario-execution/scenarioRunner.mjs'
import { commitCheck } from '../lib/unit-commit/atomicUnitCommit.mjs'
import { scenarioContainerDir, unitCheckJournalPath } from '../lib/unit-commit/unitContainer.mjs'
import { generateCoverageExecutionManifest, isCoverageContractV2 } from '../lib/pipeline/runStage.mjs'
import { defaultTask, defaultRun } from '../lib/run-context/workflowState.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const FIXTURE_DIR = join(SCRIPT_DIR, 'fixtures', 'coverage-contract-v2')
const RUNSTAGE = resolve(SCRIPT_DIR, '../lib/pipeline/runStage.mjs')
const NODE = process.execPath

const PLAN_MD = readFileSync(join(FIXTURE_DIR, 'inline_qa_plan.md'), 'utf8')
const OBJECTS_TO_CREATE = JSON.parse(readFileSync(join(FIXTURE_DIR, 'objects_to_create.json'), 'utf8'))
const ENV_BUILD_IDENTITY = { env: 'inline-e2e', build: '11.6.0700' }

// Pure test helper: pull the ```markdown fenced block out of buildTestPlanPromptV2's
// prompt — the EXACT candidate test_progress.md content a real qa-test-planner
// subagent is instructed to write verbatim. Not a re-implementation of any
// production rendering logic — just extracting what buildTestPlanPromptV2 already
// computed, so the projection driven through validateProjection/parseTestProgress
// below is byte-identical to what production would emit.
function extractV2Markdown(prompt) {
  const m = prompt.match(/```markdown\n([\s\S]*?)\n```/)
  if (!m) throw new Error('extractV2Markdown: no fenced markdown block found in prompt')
  return m[1]
}

function unitId(scenarioId, surface, mode) {
  return `${scenarioId}--${surface}--${mode}`
}

describe('coverage-contract v2 — inline e2e chain (Task 10)', () => {
  let parsedPlan
  let manifest
  let v2Markdown
  let parsedProjection

  beforeAll(() => {
    // 1) source parse (real parseQaPlan on the real fixture markdown)
    parsedPlan = parseQaPlan(PLAN_MD)

    // 2) Stage-2 fixture coverage (real validateFixtureCoverage)
    const coverage = validateFixtureCoverage(parsedPlan, OBJECTS_TO_CREATE)
    expect(coverage.ok).toBe(true)
    expect(coverage.missing).toEqual([])
    expect(coverage.dangling).toEqual([])

    // 3) immutable manifest (real buildManifest + freezeManifest)
    manifest = freezeManifest(buildManifest({
      parsedPlan, objectsToCreate: OBJECTS_TO_CREATE,
      envBuildIdentity: ENV_BUILD_IDENTITY, policy: {}, contractVersion: 2,
    }))

    // 4) v2 projection (real buildTestPlanPromptV2 -> extract -> real parseTestProgress)
    const prompt = buildTestPlanPromptV2(manifest, parsedPlan, { project: 'INLINE-CC-V2', envs: {} }, {
      strategyTestRunDir: '/tmp/no-strategy-inline-e2e',
    })
    v2Markdown = extractV2Markdown(prompt)
    parsedProjection = parseTestProgress(v2Markdown)
  })

  it('parses the fixture into 3 source scenarios spanning two browser surfaces plus one non-browser row', () => {
    expect(parsedPlan.scenarios.map((s) => s.id)).toEqual(['scenario-01', 'scenario-02', 'scenario-03'])
    expect(parsedPlan.scenarios[0].matrix.map((m) => m.surface)).toEqual(
      ['Library-Report', 'Library-Report', 'Workstation-Report'])
    expect(parsedPlan.scenarios[2].matrix.map((m) => m.surface)).toEqual(['BIWeb-Dashboard', 'BIWeb-Dashboard'])
    expect(isCoverageContractV2(parsedPlan)).toBe(true)
  })

  it('buildManifest produces the exact expected_counts for the fixture', () => {
    expect(manifest.coverage_contract_version).toBe(2)
    expect(manifest.content_hash).toMatch(/^[0-9a-f]{64}$/)
    expect(manifest.expected_counts).toEqual({
      source_scenarios: 3,
      browser_units: 6,        // 2 units x 3 scenarios (authoring+consumption)
      unsupported_units: 1,    // scenario-01's Workstation-Report/authoring row
      master_units: 3,         // one authoring unit per scenario
      secondary_units: 3,      // one consumption unit per scenario
      checks: 11,              // 8 master (3+3+2 deduped members) + 3 secondary canaries/diagnostics
    })
  })

  it('dedups the duplicated Iterates declaration to ONE check plus a warning (scenario-01\'s trailing Date)', () => {
    const scenario01MasterChecks = manifest.checks.filter(
      (c) => c.unit_id === unitId('scenario-01', 'Library-Report', 'authoring'))
    expect(scenario01MasterChecks).toHaveLength(3)
    expect(scenario01MasterChecks.map((c) => c.value).sort()).toEqual(['Char', 'Date', 'String'])
    expect(manifest.warnings).toEqual([
      { kind: 'duplicate_declaration', source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Date' },
    ])
  })

  it('merges scenario-01 and scenario-02\'s Library-Report/consumption units into ONE shared-fixture group', () => {
    const group = manifest.fixture_groups.find(
      (g) => g.surface === 'Library-Report' && g.mode === 'consumption')
    expect(group).toBeDefined()
    expect(group.fixture).toBe('QA-MetricType-Report')
    // scenario-01 is P1 (declared first-priority) -> its representative member (Date,
    // the first non-duplicate declared value) becomes the canary; scenario-02 (P2,
    // representative member String) is the conditional diagnostic.
    const scenario01Secondary = manifest.checks.find(
      (c) => c.unit_id === unitId('scenario-01', 'Library-Report', 'consumption'))
    const scenario02Secondary = manifest.checks.find(
      (c) => c.unit_id === unitId('scenario-02', 'Library-Report', 'consumption'))
    expect(group.canaryCheckId).toBe(scenario01Secondary.check_id)
    expect(group.conditionalCheckIds).toEqual([scenario02Secondary.check_id])
    expect(scenario01Secondary.status_kind).toBe('canary')
    expect(scenario02Secondary.status_kind).toBe('conditional')
  })

  it('produces one requires_artifact dependency edge per scenario (typed artifact dependency)', () => {
    expect(manifest.dependencies).toEqual([
      { from: unitId('scenario-01', 'Library-Report', 'authoring'), to: unitId('scenario-01', 'Library-Report', 'consumption'), type: 'requires_artifact' },
      { from: unitId('scenario-02', 'Library-Report', 'authoring'), to: unitId('scenario-02', 'Library-Report', 'consumption'), type: 'requires_artifact' },
      { from: unitId('scenario-03', 'BIWeb-Dashboard', 'authoring'), to: unitId('scenario-03', 'BIWeb-Dashboard', 'consumption'), type: 'requires_artifact' },
    ])
  })

  it('classifies the Workstation-Report row as unsupported — never browser/master/secondary', () => {
    const unsupported = manifest.execution_units.filter((u) => u.kind === 'unsupported')
    expect(unsupported).toHaveLength(1)
    expect(unsupported[0].surface).toBe('Workstation-Report')
    expect(unsupported[0].coverage_depth).toBeNull()
  })

  it('v2 projection: the real buildTestPlanPromptV2 template parses into 6 browser unit sections', () => {
    expect(parsedProjection.scenarios).toHaveLength(6)
    expect(parsedProjection.scenarios.map((s) => s.id).sort()).toEqual(
      manifest.execution_units.filter((u) => u.kind === 'browser').map((u) => u.id).sort())
  })

  it('validateProjection: the real (unmodified) v2 projection matches the manifest exactly — ok:true', () => {
    const gate = validateProjection(manifest, parsedProjection, parsedPlan)
    expect(gate.violations).toEqual([])
    expect(gate.ok).toBe(true)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// (a)/(b)/(c)/(d)/(e) — driven against a real temp run dir: coverage_execution_
// manifest.json + test_progress.md + scenarios/<unitId>/check_journal.json (written
// via the REAL commitCheck commit boundary — the same one markCheckCli.mjs calls).
// ─────────────────────────────────────────────────────────────────────────────
describe('coverage-contract v2 — journal, resume, and failure-triggered expansion (Task 10)', () => {
  let runDir
  let manifest
  let masterUnitChecks
  let dateCheck
  let stringCheck
  const MASTER_UNIT = unitId('scenario-01', 'Library-Report', 'authoring')

  beforeAll(async () => {
    runDir = mkdtempSync(join(tmpdir(), 'qabt-cc-v2-e2e-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), PLAN_MD)
    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify(ENV_BUILD_IDENTITY))
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify(OBJECTS_TO_CREATE))

    const parsedPlan = parseQaPlan(PLAN_MD)
    manifest = freezeManifest(buildManifest({
      parsedPlan, objectsToCreate: OBJECTS_TO_CREATE,
      envBuildIdentity: ENV_BUILD_IDENTITY, policy: {}, contractVersion: 2,
    }))
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifest))

    const prompt = buildTestPlanPromptV2(manifest, parsedPlan, { project: 'INLINE-CC-V2', envs: {} }, {
      strategyTestRunDir: '/tmp/no-strategy-inline-e2e',
    })
    writeFileSync(join(runDir, 'test_progress.md'), extractV2Markdown(prompt))

    masterUnitChecks = manifest.checks.filter((c) => c.unit_id === MASTER_UNIT)
    dateCheck = masterUnitChecks.find((c) => c.value === 'Date')
    stringCheck = masterUnitChecks.find((c) => c.value === 'String')

    // Seed the check journal via the REAL commit boundary (atomicUnitCommit.commitCheck
    // — the same function markCheckCli.mjs's `mark-check` CLI calls): Date passes,
    // String crashes (terminal fail).
    await commitCheck({
      runDir, kind: 'scenario', unitId: MASTER_UNIT, checkId: dateCheck.check_id,
      status: 'pass', checkKind: 'value', attempt: 1, generation: 1,
      evidence: { snapshot: 'Date metric rendered formatted' },
    })
    await commitCheck({
      runDir, kind: 'scenario', unitId: MASTER_UNIT, checkId: stringCheck.check_id,
      status: 'fail', checkKind: 'value', attempt: 1, generation: 1,
      evidence: { error: 'String metric rendered as raw text — crashed the format assertion' },
    })
  })

  function readJournal() {
    return JSON.parse(readFileSync(unitCheckJournalPath(scenarioContainerDir(runDir, MASTER_UNIT)), 'utf8'))
  }

  // (a) Date is journaled/ticked independently by check_id.
  it('(a) Date PASS and String FAIL are journaled independently by check_id, on the same unit', () => {
    const journal = readJournal()
    expect(latestEventForCheck(journal, dateCheck.check_id).status).toBe('pass')
    expect(latestEventForCheck(journal, stringCheck.check_id).status).toBe('fail')

    const results = deriveCheckResults(journal, { ...manifest, checks: masterUnitChecks })
    const byValue = Object.fromEntries(results.map((r) => [r.value, r.status]))
    expect(byValue.Date).toBe('pass')
    expect(byValue.String).toBe('fail')
    // Char never journaled — stays at its manifest-declared default (master/required -> pending),
    // proving Date's tick did not bleed into a sibling check's status.
    expect(byValue.Char).toBe('pending')
  })

  // (b) redispatch resumes from String, preserving Date only under an unchanged fingerprint.
  it('(b) planCheckResume resumes at String, carrying Date forward under the SAME manifest fingerprint', () => {
    const journal = readJournal()
    const priorCheckResults = deriveCheckResults(journal, { ...manifest, checks: masterUnitChecks })

    const resumePlan = planCheckResume({ unit: {}, checks: masterUnitChecks, priorCheckResults, manifest })
    const byValue = Object.fromEntries(masterUnitChecks.map((c, i) => [c.value, resumePlan[i]]))

    expect(byValue.Date.action).toBe('carry_forward')
    expect(byValue.String.action).toBe('dispatch')
    expect(byValue.Char.action).toBe('dispatch')

    const next = firstIncompleteCheck(resumePlan)
    expect(next.check_id).toBe(stringCheck.check_id)
  })

  it('(b) Date is NOT preserved once the manifest fingerprint changes (env/build regen invalidates carry-forward)', () => {
    const journal = readJournal()
    const priorCheckResults = deriveCheckResults(journal, { ...manifest, checks: masterUnitChecks })

    // Simulate a fresh manifest regeneration under a different build — same checks,
    // same fixtures, but env_build_identity changed. Per manifestFreeze.carryForwardResults
    // / checkResult.canCarryForwardCheck, ANY fingerprint mismatch forces a replay —
    // no partial credit.
    const regenManifest = { ...manifest, env_build_identity: { env: 'inline-e2e', build: '11.6.0800' } }
    const resumePlan = planCheckResume({ unit: {}, checks: masterUnitChecks, priorCheckResults, manifest: regenManifest })
    const dateEntry = resumePlan.find((r) => r.check_id === dateCheck.check_id)

    expect(dateEntry.action).toBe('dispatch')
    expect(dateEntry.invalidate).toBe(true)
    expect(dateEntry.reason).toBe('fingerprint_mismatch')
  })

  // (c) a secondary-canary failure activates its fixture group.
  it('(c) failing the Library-Report/consumption fixture group\'s canary (scenario-01, Date) activates its conditional sibling (scenario-02, String)', async () => {
    const canaryUnit = unitId('scenario-01', 'Library-Report', 'consumption')
    const canaryCheck = manifest.checks.find((c) => c.unit_id === canaryUnit)
    expect(canaryCheck.status_kind).toBe('canary')

    // Commit the real fail event to the canary's own unit journal (proves the
    // storage side, not just the pure activation function below).
    await commitCheck({
      runDir, kind: 'scenario', unitId: canaryUnit, checkId: canaryCheck.check_id,
      status: 'fail', checkKind: 'value', attempt: 1, generation: 1,
      evidence: { error: 'canary parity check failed on Library-Report consumption' },
    })
    const canaryJournal = JSON.parse(readFileSync(unitCheckJournalPath(scenarioContainerDir(runDir, canaryUnit)), 'utf8'))
    expect(latestEventForCheck(canaryJournal, canaryCheck.check_id).status).toBe('fail')

    const activated = activateAfterFailure(manifest, { check_id: canaryCheck.check_id, status: 'fail' })
    const conditionalUnit = unitId('scenario-02', 'Library-Report', 'consumption')
    const conditionalCheck = manifest.checks.find((c) => c.unit_id === conditionalUnit)
    expect(conditionalCheck.status_kind).toBe('conditional')
    expect(activated).toEqual([conditionalCheck.check_id])
  })

  // (d) a master-value failure activates the matching secondary diagnostic.
  it('(d) failing scenario-01\'s master String check activates scenario-02\'s conditional String diagnostic', () => {
    expect(stringCheck.coverage_depth).toBe('master')
    const activated = activateAfterFailure(manifest, { check_id: stringCheck.check_id, status: 'fail' })

    const conditionalUnit = unitId('scenario-02', 'Library-Report', 'consumption')
    const conditionalCheck = manifest.checks.find((c) => c.unit_id === conditionalUnit)
    expect(conditionalCheck.dimension).toBe('metric-data-type')
    expect(conditionalCheck.value).toBe('String')
    expect(conditionalCheck.status_kind).toBe('conditional')
    expect(activated).toEqual([conditionalCheck.check_id])
  })

  // (e) aggregateStatus: fail > blocked > partial > pass_with_parity > pass, strictly.
  describe('(e) aggregateStatus strict precedence', () => {
    it('the FULL manifest (with scenario-01\'s committed String failure) aggregates to fail', () => {
      const journal = readJournal()
      const allResults = deriveCheckResults(journal, manifest)
      const agg = aggregateStatus(manifest, allResults, null)
      expect(agg.status).toBe('fail')
    })

    it('a scenario-03-scoped view (no unsupported unit) is pass_with_parity when every check passes', () => {
      // scenario-03 (BIWeb-Dashboard) carries no unsupported row — isolating it from
      // scenario-01's Workstation-Report row proves aggregateStatus's pass_with_parity
      // path directly. The FULL manifest can never itself report pass_with_parity: its
      // unsupported unit caps computeBaseStatus at partial (or worse) unconditionally,
      // per statusAggregate.mjs's strict precedence — this is a real, scoped subset of
      // the SAME frozen manifest, not a fabricated one.
      const scoped = {
        ...manifest,
        execution_units: manifest.execution_units.filter((u) => u.source_scenario_id === 'scenario-03'),
        checks: manifest.checks.filter((c) => c.source_scenario_id === 'scenario-03'),
        source_scenarios: manifest.source_scenarios.filter((s) => s.id === 'scenario-03'),
      }
      const cleanResults = scoped.checks.map((c) => ({ check_id: c.check_id, status: 'pass' }))
      const agg = aggregateStatus(scoped, cleanResults, null)
      expect(agg.status).toBe('pass_with_parity')
    })

    it('the same scenario-03-scoped view aggregates to fail the moment one check fails', () => {
      const scoped = {
        ...manifest,
        execution_units: manifest.execution_units.filter((u) => u.source_scenario_id === 'scenario-03'),
        checks: manifest.checks.filter((c) => c.source_scenario_id === 'scenario-03'),
        source_scenarios: manifest.source_scenarios.filter((s) => s.id === 'scenario-03'),
      }
      const results = scoped.checks.map((c) =>
        (c.coverage_depth === 'master' && c.value === 'Bar') ? { check_id: c.check_id, status: 'fail' } : { check_id: c.check_id, status: 'pass' })
      const agg = aggregateStatus(scoped, results, null)
      expect(agg.status).toBe('fail')
    })
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// (f) v1 isolation — a fixture with NO Iterates: declarations must never produce a
// v2 manifest, and reconciles on the v1 (steps-based) path.
// ─────────────────────────────────────────────────────────────────────────────
describe('coverage-contract v1 isolation (Task 10)', () => {
  const V1_PLAN_MD = `Legacy Metric QA Plan
- Formatting
    - Metric formatting
        - <P1> Metric renders correctly
            - Given a report with a metric
                - Then it renders correctly
`

  const V1_TEST_PROGRESS_MD = `# Test Progress — V1-ISO-1

## Scenarios

### scenario-01 — Metric renders correctly (P1)
**Status:** ⏳ Pending
**Steps:**
1. [ ] Navigate to the report
2. [ ] Verify the metric renders

**Expected:** Metric renders.
**Notes:** none
`

  let runDir
  beforeAll(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qabt-cc-v1-iso-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), V1_PLAN_MD)
    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ envs: {} }))
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({ standalone_files: [], strategy_objects: [] }))
  })

  it('parseQaPlan yields no Iterates: members — isCoverageContractV2 is false', () => {
    const parsed = parseQaPlan(V1_PLAN_MD)
    expect(parsed.scenarios[0].iterates).toEqual([])
    expect(isCoverageContractV2(parsed)).toBe(false)
  })

  it('generateCoverageExecutionManifest returns null and writes no manifest file for a v1 run', async () => {
    const result = await generateCoverageExecutionManifest(runDir)
    expect(result).toBeNull()
    expect(existsSync(join(runDir, 'coverage_execution_manifest.json'))).toBe(false)
  })

  it('parseTestProgress takes the v1 (steps-based) branch — no .checks field anywhere', () => {
    const parsed = parseTestProgress(V1_TEST_PROGRESS_MD)
    expect(parsed.scenarios).toHaveLength(1)
    expect(parsed.scenarios[0].steps).toHaveLength(2)
    expect(parsed.scenarios[0].checks).toBeUndefined()
    expect(parsed.scenarios[0].setup_steps).toBeUndefined()
  })

  it('reconciles a terminal v1 scenario status through reconcileScenariosWithTask (v1 path unaffected)', () => {
    const parsed = parseTestProgress(V1_TEST_PROGRESS_MD)
    const taskScenarios = [{ id: 'scenario-01', status: 'pass' }]
    const reconciled = reconcileScenariosWithTask(parsed.scenarios, taskScenarios)
    expect(reconciled[0].status).toBe('pass')
    expect(reconciled[0].steps).toHaveLength(2)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Gap A live-dispatch proof — drives the ACTUAL runExecution/dispatch path (real
// subprocess, real parsed v2 test_progress.md) rather than directly-constructed
// objects or the LEGACY_RESUME_NO_TEST_PROGRESS shortcut (which every prior v2
// runStage test used — see runStageArtifactReady.test.mjs's own header comment).
// Proves runExecution's executable filter AND buildScenarioPrompt's v2 branch (both
// fixed in this task) actually engage from a real parsed v2 document.
// ─────────────────────────────────────────────────────────────────────────────
describe('Gap A live-dispatch proof — runExecution dispatches a real v2 unit end-to-end (Task 10)', () => {
  let runDir
  let manifest

  beforeAll(() => {
    runDir = mkdtempSync(join(tmpdir(), 'qabt-cc-v2-live-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({
      url: 'https://example.com', user: 'test', project: 'INLINE-CC-V2-LIVE', headless: true, envs: {},
    }))
    writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), PLAN_MD)
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify(OBJECTS_TO_CREATE))

    const parsedPlan = parseQaPlan(PLAN_MD)
    manifest = freezeManifest(buildManifest({
      parsedPlan, objectsToCreate: OBJECTS_TO_CREATE,
      envBuildIdentity: ENV_BUILD_IDENTITY, policy: {}, contractVersion: 2,
    }))
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifest))

    const prompt = buildTestPlanPromptV2(manifest, parsedPlan, { project: 'INLINE-CC-V2-LIVE', envs: {} }, {
      strategyTestRunDir: '/tmp/no-strategy-inline-e2e-live',
    })
    writeFileSync(join(runDir, 'test_progress.md'), extractV2Markdown(prompt))

    const base = defaultTask('INLINE-CC-V2-LIVE')
    const task = {
      ...base,
      status: 'in_progress',
      stages: {
        ...base.stages,
        init: { status: 'completed', started_at: null, completed_at: null },
        dependency_classification: { status: 'completed', started_at: null, completed_at: null },
        profile_collection: { status: 'completed', started_at: null, completed_at: null },
        test_plan: { status: 'completed', started_at: null, completed_at: null },
        review: { status: 'completed', started_at: null, completed_at: null },
        user_plan_approval: { status: 'completed', started_at: null, completed_at: null },
        object_creation: { status: 'completed', started_at: null, completed_at: null },
        execution: { status: 'in_progress', started_at: null, completed_at: null },
      },
      scenarios: [],
    }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({
      ...defaultRun('INLINE-CC-V2-LIVE'), strategy_test_run_dir: '/tmp/no-strategy-inline-e2e-live',
    }))
  })

  function runExecutionStage() {
    return spawnSync(NODE, [RUNSTAGE, 'execution', runDir], { env: { ...process.env }, encoding: 'utf8', timeout: 15000 })
  }

  function spawnManifestFromStdout(stdout) {
    const match = stdout.match(/SPAWN_MANIFEST: (.+)/)
    return match ? JSON.parse(readFileSync(match[1].trim(), 'utf8')) : null
  }

  it('dispatches master (producer) units built from a REAL parsed v2 test_progress.md, with a check-based v2 prompt', () => {
    const r = runExecutionStage()
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/SPAWN_MANIFEST/)

    const spawned = spawnManifestFromStdout(r.stdout)
    const requests = spawned.requests || []
    expect(requests.length).toBeGreaterThan(0)

    const dispatchedIds = requests.map((req) => req.scenario_id ?? req.openclaw?.env?.QA_BROWSER_UNIT_ID)
    const masterUnitIds = manifest.execution_units.filter((u) => u.coverage_depth === 'master').map((u) => u.id)
    const secondaryUnitIds = manifest.execution_units.filter((u) => u.coverage_depth === 'secondary').map((u) => u.id)

    // Every master (producer) unit is eligible immediately (nothing depends ON it);
    // every secondary (consumer) unit is typed-dependency-blocked until its producer's
    // artifact_ready event exists — proving the SAME typed-dependency gate Task 7 wired
    // now also engages for a real parsed v2 document, not just the legacy-resume shim.
    expect(dispatchedIds.every((id) => masterUnitIds.includes(id))).toBe(true)
    expect(dispatchedIds.some((id) => secondaryUnitIds.includes(id))).toBe(false)

    // Gap A proof: the dispatched prompt was built from `scenario.checks`/`setup_steps`
    // (not "No predefined steps.") — it names the v2 reporting contract and at least
    // one real manifest check_id verbatim.
    const dispatchedRequest = requests.find((req) => masterUnitIds.includes(req.scenario_id ?? req.openclaw?.env?.QA_BROWSER_UNIT_ID))
    const prompt = dispatchedRequest.openclaw.args.task
    expect(prompt).not.toContain('No predefined steps.')
    expect(prompt).toContain('coverage-contract v2')
    expect(prompt).toContain('markCheckCli.mjs mark-check')

    // The emitted mark-check contract must carry --evidence. checkJournal rejects any
    // TERMINAL status with empty evidence (EVIDENCE_REQUIRED, exit 3), so a bare
    // `--status pass|fail|blocked` invocation can never record a verdict. Executors pipe
    // the output, which masks exit 3 — the verdict is then silently lost and the unit
    // aggregates to `partial` for a check it actually evaluated. Assert the taught command
    // is one that can succeed.
    const markCheckLine = prompt.split('\n').find((l) => l.includes('markCheckCli.mjs mark-check'))
    expect(markCheckLine).toContain('--evidence')

    // The taught command must also be RUNNABLE. The script path was emitted relative to the
    // skill dir while the runDir next to it is absolute, and the task never says to cd
    // anywhere — so an executor at the repo root (where they actually run) got
    // MODULE_NOT_FOUND, exit 1. Same failure class as the missing --evidence: a documented
    // invocation that cannot succeed, silently losing the verdict whenever it is piped.
    // Resolve the script token the same way a shell would and assert it exists on disk.
    const scriptToken = markCheckLine.trim().split(/\s+/)[1]
    expect(existsSync(scriptToken), `taught mark-check script path is not resolvable: ${scriptToken}`).toBe(true)

    // The taught command must stamp the generation it was dispatched at. markCheckCli
    // defaults `--generation` to 1, and the journal's STALE_GENERATION guard rejects an
    // event whose generation is below the journal max — so on any redispatch (generation
    // 2+) an executor copying the template verbatim under-stamps to 1 and its verdict is
    // rejected with exit 4, silently, whenever the command is piped.
    const dispatchedGeneration = dispatchedRequest.generation ?? 1
    expect(markCheckLine).toContain(`--generation ${dispatchedGeneration}`)
    const dispatchedUnitId = dispatchedRequest.scenario_id ?? dispatchedRequest.openclaw?.env?.QA_BROWSER_UNIT_ID
    const dispatchedUnitChecks = manifest.checks.filter((c) => c.unit_id === dispatchedUnitId)
    expect(dispatchedUnitChecks.length).toBeGreaterThan(0)
    expect(prompt).toContain(dispatchedUnitChecks[0].check_id)
  })
})
