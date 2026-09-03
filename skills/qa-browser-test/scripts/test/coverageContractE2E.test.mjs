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
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnResilient } from '../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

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
import { buildFinalReportPrompt } from '../lib/run-reporting/finalReportBuilder.mjs'
import { latestEventForCheck } from '../lib/coverage-contract/checkJournal.mjs'
import { planCheckResume, firstIncompleteCheck } from '../lib/scenario-execution/scenarioRunner.mjs'
import { commitCheck } from '../lib/unit-commit/atomicUnitCommit.mjs'
import { scenarioContainerDir, unitCheckJournalPath } from '../lib/unit-commit/unitContainer.mjs'
import { generateCoverageExecutionManifest, isCoverageContractV2 } from '../lib/coverage-contract/manifestGeneration.mjs'
import { defaultTask, loadState } from '../lib/run-context/workflowState.mjs'
import { defaultRun } from '../lib/run-context/runIdentity.mjs'
import { sha256Bytes } from '../../../../lib/canonical-json.mjs'
import {
  initializeProgressStore, validateCanonicalProgress, mutateProgressUnit,
} from '../lib/progress-tracking/progressStore.mjs'
import { readProgress } from '../lib/progress-tracking/progressRepository.mjs'
import { extractUnitBlocks } from '../lib/progress-tracking/progressFragment.mjs'
import { runProgressPlanningStage } from '../lib/pipeline/progressPlanningStage.mjs'
import { runShardedReviewStage } from '../lib/review/shardedReviewStage.mjs'
import { runProgressApprovalStage } from '../lib/pipeline/progressApprovalStage.mjs'
import { classifyGateViolations } from '../lib/coverage-contract/gateRouter.mjs'
import { localApplicableRubrics, headerApplicableRubrics } from '../lib/review/reviewRubrics.mjs'
import { installObjectsManifest, readObjectsManifest } from '../lib/object-provisioning/objectsRepository.mjs'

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
      acceptance_checks: 0,    // every scenario declares Iterates -> iteration checks only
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
    runDir = mkdtempSync(join(tmpdir(), 'cve2-'))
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
// Task 8 (fix A3 part 3) — zero-iteration v2 plan: the full chain (parse -> build
// -> freeze -> scaffold render -> journal a pass+fail acceptance check -> derive
// results -> final report) for a source scenario with NO Iterates: declaration.
// Its two browser units carry ONLY acceptance checks (check_kind: 'acceptance',
// action/expected) except the SECONDARY unit, which also coexists with the
// pre-existing null-dimension parity-canary ITERATION check (buildSecondaryCandidates'
// member fallback, frozen buildManifestBody behavior, orthogonal to Task 7/8).
// Directly composes buildManifest/freezeManifest/buildTestPlanPromptV2 (same pattern
// as the "inline e2e chain" describe block above) rather than routing through
// isCoverageContractV2/generateCoverageExecutionManifest — that gate answers a
// DIFFERENT question (whether ANY scenario in a whole plan file iterates, deciding
// v1-vs-v2 for the pipeline as a whole) and is orthogonal to what this task threads
// through the tagged check union itself.
// ─────────────────────────────────────────────────────────────────────────────
const ZERO_ITERATION_PLAN_MD = `Prompted Dossier QA Plan
- Import
    - Dossier import
        - <P1> Prompted dossier import
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - Given a Library report bound to the fixture
                - When the user clicks Run
                    - Then the dossier renders the filtered grid
`

describe('coverage-contract v2 — zero-iteration acceptance-check chain (Task 8)', () => {
  const MASTER_UNIT = unitId('scenario-01', 'Library-Report', 'authoring')
  const SECONDARY_UNIT = unitId('scenario-01', 'Library-Report', 'consumption')

  let runDir
  let parsedPlan
  let manifest
  let masterAcceptanceCheck
  let secondaryAcceptanceCheck
  let nullCanaryCheck
  let parsedProjection

  beforeAll(() => {
    runDir = mkdtempSync(join(tmpdir(), 'e2e-'))

    // 1) source parse — real parseQaPlan on a zero-iteration scenario.
    parsedPlan = parseQaPlan(ZERO_ITERATION_PLAN_MD)

    // 2) Stage-2 fixture coverage — no Iterates declared, so completeness/dangling
    // checks are trivially satisfied with no bindings at all (unbound acceptance
    // checks are legal — acceptanceChecks.mjs's resolveAcceptanceFixture).
    const coverage = validateFixtureCoverage(parsedPlan, { acceptance_fixture_bindings: [] })
    expect(coverage.ok).toBe(true)

    // 3) immutable manifest (real buildManifest + freezeManifest)
    manifest = freezeManifest(buildManifest({
      parsedPlan, objectsToCreate: { acceptance_fixture_bindings: [] },
      envBuildIdentity: ENV_BUILD_IDENTITY, policy: {}, contractVersion: 2,
    }))
    // commitCheck's v2-unitId guard (assertManifestReadable) requires a readable
    // frozen manifest on disk before it will accept any check event.
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifest))

    masterAcceptanceCheck = manifest.checks.find((c) => c.unit_id === MASTER_UNIT && c.check_kind === 'acceptance')
    secondaryAcceptanceCheck = manifest.checks.find((c) => c.unit_id === SECONDARY_UNIT && c.check_kind === 'acceptance')
    nullCanaryCheck = manifest.checks.find((c) => c.unit_id === SECONDARY_UNIT && c.check_kind === 'iteration')

    // 4) v2 projection (real buildTestPlanPromptV2 -> extract -> real parseTestProgress)
    const prompt = buildTestPlanPromptV2(manifest, parsedPlan, { project: 'INLINE-CC-V2-ACC', envs: {} }, {
      strategyTestRunDir: '/tmp/no-strategy-inline-e2e-acc',
    })
    parsedProjection = parseTestProgress(extractV2Markdown(prompt))
  })

  it('buildManifest emits ONLY acceptance checks on the master unit, plus one coexisting null-dimension parity canary on the secondary unit', () => {
    expect(manifest.expected_counts.acceptance_checks).toBe(2) // 1 expected-bearing step x 2 browser units
    expect(masterAcceptanceCheck).toBeDefined()
    expect(secondaryAcceptanceCheck).toBeDefined()
    expect(nullCanaryCheck).toBeDefined()
    expect(manifest.checks.filter((c) => c.unit_id === MASTER_UNIT)).toHaveLength(1) // acceptance only — no iteration check at all
    expect(manifest.checks.filter((c) => c.unit_id === SECONDARY_UNIT)).toHaveLength(2) // acceptance + iteration canary
  })

  it('every acceptance check carries action/expected and its unit\'s coverage_depth, never dimension/value', () => {
    expect(masterAcceptanceCheck.action).toBe('When the user clicks Run')
    expect(masterAcceptanceCheck.expected).toBe('Then the dossier renders the filtered grid')
    expect(masterAcceptanceCheck.coverage_depth).toBe('master')
    expect(masterAcceptanceCheck.dimension).toBeUndefined()
    expect(masterAcceptanceCheck.value).toBeUndefined()
  })

  it('the REAL rendered v2 projection shows the acceptance line as action → expected, never "undefined = undefined" — reproduces and fixes the Task 7 reviewer-flagged defect', () => {
    const prompt = buildTestPlanPromptV2(manifest, parsedPlan, { project: 'INLINE-CC-V2-ACC', envs: {} }, {
      strategyTestRunDir: '/tmp/no-strategy-inline-e2e-acc',
    })
    expect(prompt).toContain(`\`${masterAcceptanceCheck.check_id}\` When the user clicks Run → Then the dossier renders the filtered grid`)
    expect(prompt).not.toContain('undefined = undefined')
    // The coexisting null-dimension parity canary keeps its pre-existing byte-stable
    // rendering — never reformatted as an acceptance line.
    expect(prompt).toContain(`\`${nullCanaryCheck.check_id}\` null = null`)
  })

  it('validateProjection: the real (unmodified) v2 projection matches the manifest exactly — ok:true, including every acceptance check', () => {
    const gate = validateProjection(manifest, parsedProjection, parsedPlan)
    expect(gate).toEqual({ ok: true, violations: [] })
  })

  it('journals a FAIL on the master acceptance check and a PASS on the secondary acceptance check via the real commit boundary', async () => {
    await commitCheck({
      runDir, kind: 'scenario', unitId: MASTER_UNIT, checkId: masterAcceptanceCheck.check_id,
      status: 'fail', checkKind: 'value', attempt: 1, generation: 1,
      evidence: { error: 'Run did not filter the grid' },
    })
    await commitCheck({
      runDir, kind: 'scenario', unitId: SECONDARY_UNIT, checkId: secondaryAcceptanceCheck.check_id,
      status: 'pass', checkKind: 'value', attempt: 1, generation: 1,
      evidence: { snapshot: 'grid filtered as expected' },
    })

    const masterJournal = JSON.parse(readFileSync(unitCheckJournalPath(scenarioContainerDir(runDir, MASTER_UNIT)), 'utf8'))
    const secondaryJournal = JSON.parse(readFileSync(unitCheckJournalPath(scenarioContainerDir(runDir, SECONDARY_UNIT)), 'utf8'))
    expect(latestEventForCheck(masterJournal, masterAcceptanceCheck.check_id).status).toBe('fail')
    expect(latestEventForCheck(secondaryJournal, secondaryAcceptanceCheck.check_id).status).toBe('pass')

    // derive results — check_kind/action/expected carried through, dimension/value stay
    // null for the acceptance entries.
    const masterResults = deriveCheckResults(masterJournal, { ...manifest, checks: manifest.checks.filter((c) => c.unit_id === MASTER_UNIT) })
    const secondaryResults = deriveCheckResults(secondaryJournal, { ...manifest, checks: manifest.checks.filter((c) => c.unit_id === SECONDARY_UNIT) })
    const masterResult = masterResults.find((r) => r.check_id === masterAcceptanceCheck.check_id)
    const secondaryResult = secondaryResults.find((r) => r.check_id === secondaryAcceptanceCheck.check_id)

    expect(masterResult.status).toBe('fail')
    expect(masterResult.check_kind).toBe('acceptance')
    expect(masterResult.action).toBe('When the user clicks Run')
    expect(secondaryResult.status).toBe('pass')
    expect(secondaryResult.check_kind).toBe('acceptance')

    // no-expansion on the acceptance failure — the whole point of Task 8's scheduler guard.
    expect(activateAfterFailure(manifest, { check_id: masterAcceptanceCheck.check_id, status: 'fail' })).toEqual([])

    // final report — both acceptance rows render as action → expected with status;
    // the coexisting null-dimension canary (never journaled here) stays dropped.
    const allResults = [...masterResults, ...secondaryResults]
    const reportPrompt = buildFinalReportPrompt({
      runId: 'INLINE-CC-V2-ACC', runDir, summary: { total: 2, pass: 1, fail: 1, blocked: 0 },
      scenarioResults: [], outputFile: join(runDir, 'final_report.md'), strategyTestRunDir: '/tmp/no-strategy-inline-e2e-acc',
      coverageStatus: aggregateStatus(manifest, allResults, null), checkResults: allResults,
    })
    expect(reportPrompt).toContain('## Coverage Evidence by (dimension, value)')
    expect(reportPrompt).toContain('When the user clicks Run → Then the dossier renders the filtered grid')
    expect(reportPrompt).toContain('Run did not filter the grid')
    expect(reportPrompt).toContain('grid filtered as expected')
    expect(reportPrompt).not.toContain('undefined')

    // The overall run status reflects the acceptance failure — fail, strictly, same
    // precedence as an iteration-check failure.
    expect(aggregateStatus(manifest, allResults, null).status).toBe('fail')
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
    runDir = mkdtempSync(join(tmpdir(), 'iso-'))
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
    const result = await generateCoverageExecutionManifest(runDir, { QA_CLARIFICATION_LEGACY: '1' })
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
    runDir = mkdtempSync(join(tmpdir(), 'live-'))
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
    return spawnResilient(NODE, [RUNSTAGE, 'execution', runDir], { env: { ...process.env }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  }

  function spawnManifestFromStdout(stdout) {
    const match = stdout.match(/SPAWN_MANIFEST: (.+)/)
    return match ? JSON.parse(readFileSync(match[1].trim(), 'utf8')) : null
  }

  it('dispatches master (producer) units built from a REAL parsed v2 test_progress.md, with a check-based v2 prompt', { timeout: 45000 }, () => {
    const r = runExecutionStage()
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/SPAWN_MANIFEST/)

    const spawned = spawnManifestFromStdout(r.stdout)
    const requests = spawned.requests || []
    expect(requests.length).toBeGreaterThan(0)

    const dispatchedIds = requests.map((req) => req.scenario_id ?? req.dispatch?.env?.QA_BROWSER_UNIT_ID)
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
    const dispatchedRequest = requests.find((req) => masterUnitIds.includes(req.scenario_id ?? req.dispatch?.env?.QA_BROWSER_UNIT_ID))
    const prompt = dispatchedRequest.dispatch.args.task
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
    const dispatchedUnitId = dispatchedRequest.scenario_id ?? dispatchedRequest.dispatch?.env?.QA_BROWSER_UNIT_ID
    const dispatchedUnitChecks = manifest.checks.filter((c) => c.unit_id === dispatchedUnitId)
    expect(dispatchedUnitChecks.length).toBeGreaterThan(0)
    expect(prompt).toContain(dispatchedUnitChecks[0].check_id)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// Task 18 (run-dir-sharding close-out) — INTEGRATED canonical sharded-run
// flows. Every per-stage state machine below already has exhaustive focused
// coverage in its own Task 10-17 test file (progressStore.test.mjs,
// progressPlanningStage.test.mjs, shardedReviewStage.test.mjs,
// progressApprovalStage.test.mjs, gateRouter.test.mjs) — those are NOT
// duplicated here. What this section adds is the chains: store → waves →
// review → rewrite → approval → runtime, driven end-to-end on one run dir.
// ─────────────────────────────────────────────────────────────────────────────

const T18_LIB_1 = 'scenario-001--Library-Dashboard--view'
const T18_BIWEB = 'scenario-001--BIWeb-Document--view'
const T18_LIB_2 = 'scenario-002--Library-Dashboard--edit'
const T18_WS = 'scenario-002--Webstation-Editor--view'
const T18_LIB_3 = 'scenario-003--Library-Dashboard--view'

// Same 5-unit/3-family shape progressPlanningStage.test.mjs and
// shardedReviewStage.test.mjs seed, PLUS one deliberately cross-shard
// dependency edge (library unit -> webstation unit) for the closure proof.
function t18Manifest() {
  return {
    coverage_contract_version: 2,
    expected_counts: { browser_units: 5, checks: 5 },
    source_scenarios: [
      { id: 'scenario-001', title: 'Login flow', priority: 'P1' },
      { id: 'scenario-002', title: 'Grid sort', priority: 'P2' },
      { id: 'scenario-003', title: 'Export to Excel', priority: 'P2' },
    ],
    execution_units: [
      { id: T18_LIB_1, source_scenario_id: 'scenario-001', surface: 'Library-Dashboard', mode: 'view', kind: 'browser', coverage_depth: 'master' },
      { id: T18_BIWEB, source_scenario_id: 'scenario-001', surface: 'BIWeb-Document', mode: 'view', kind: 'browser', coverage_depth: 'secondary' },
      { id: T18_LIB_2, source_scenario_id: 'scenario-002', surface: 'Library-Dashboard', mode: 'edit', kind: 'browser', coverage_depth: 'master' },
      { id: T18_WS, source_scenario_id: 'scenario-002', surface: 'Webstation-Editor', mode: 'view', kind: 'browser', coverage_depth: 'secondary' },
      { id: T18_LIB_3, source_scenario_id: 'scenario-003', surface: 'Library-Dashboard', mode: 'view', kind: 'browser', coverage_depth: 'master' },
    ],
    checks: [
      { check_id: 'chk-001a', unit_id: T18_LIB_1, dimension: 'rows', value: '86', fixture_name: 'QA-Dash' },
      { check_id: 'chk-002a', unit_id: T18_BIWEB, dimension: 'title', value: 'Login flow', fixture_name: 'QA-Doc' },
      { check_id: 'chk-003a', unit_id: T18_LIB_2, dimension: 'edit', value: 'saves', fixture_name: 'QA-Dash' },
      { check_id: 'chk-004a', unit_id: T18_WS, dimension: 'editor', value: 'opens', fixture_name: 'QA-Dash' },
      { check_id: 'chk-005a', unit_id: T18_LIB_3, dimension: 'export', value: 'xlsx', fixture_name: 'QA-Dash' },
    ],
    dependencies: [
      { from: T18_LIB_1, to: T18_LIB_2, type: 'fixture' },
      { from: T18_LIB_2, to: T18_WS, type: 'requires_artifact' }, // cross-shard: library-01 -> webstation-01
    ],
  }
}

const T18_ENV_INFO = {
  project: 'CC-T18',
  envs: {
    library: { urls: { default: 'https://env/MicroStrategyLibrary' }, users: { admin: 'u' } },
    webstation: { urls: {}, users: {} },
    bi_web: { urls: {}, users: {} },
  },
}

const T18_OBJECTS = {
  standalone_files: [],
  strategy_objects: [{ name: 'QA-Dash', object_type: 'dashboard', when_to_use: 'shared fixture' }],
}

function t18SeedRun(manifestObj = t18Manifest()) {
  const runDir = mkdtempSync(join(tmpdir(), 't18-'))
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifestObj))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), PLAN_MD)
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify(T18_ENV_INFO))
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify(T18_OBJECTS))
  writeFileSync(join(runDir, 'run.json'), JSON.stringify({
    run_id: 'CC-T18', strategy_test_run_dir: '/tmp/no-strategy-t18', started_at: new Date().toISOString(),
  }))
  return runDir
}

async function t18State(runDir) {
  return loadState(runDir, { runId: 'CC-T18', qaPlanPath: '', envs: null, flags: {} })
}

// Drive one stage invocation, normalizing the SpawnSignal protocol.
async function t18Drive(stageFn, runDir, extra) {
  const state = await t18State(runDir)
  try {
    const result = await stageFn(state, { runDir }, extra)
    return { spawned: false, result }
  } catch (err) {
    if (err?.type === 'SpawnSignal') {
      return { spawned: true, manifestPath: err.manifestPath, manifest: JSON.parse(readFileSync(err.manifestPath, 'utf8')) }
    }
    throw err
  }
}

function t18FillSetup(stagingFile) {
  const blocks = extractUnitBlocks(readFileSync(stagingFile, 'utf8'))
  const updated = blocks
    .map((b) => b.text.replace(/(\*\*Setup:\*\*\n)1\. \[ \] .*/, '$11. [ ] Open the fixture and prepare'))
    .join('\n')
  writeFileSync(stagingFile, updated)
}

function t18RequestFor(wave, key, value) {
  return wave.manifest.requests.find((r) => r[key] === value)
}

function t18ShardFiles(runDir) {
  const dir = join(runDir, 'test_progress', 'shards')
  return Object.fromEntries(readdirSync(dir).map((f) => [f, readFileSync(join(dir, f), 'utf8')]))
}

describe('Task 18 — small v2 run: one progress shard, canonical from birth', () => {
  it('initializeProgressStore produces exactly one shard for a one-family run, and the assembled projection passes the structural gate', async () => {
    const m = {
      ...t18Manifest(),
      expected_counts: { browser_units: 2, checks: 2 },
      execution_units: t18Manifest().execution_units.filter((u) => [T18_LIB_1, T18_LIB_2].includes(u.id)),
      checks: t18Manifest().checks.filter((c) => [T18_LIB_1, T18_LIB_2].includes(c.unit_id)),
      dependencies: [{ from: T18_LIB_1, to: T18_LIB_2, type: 'fixture' }],
    }
    const runDir = t18SeedRun(m)

    const store = await initializeProgressStore(runDir, {})
    expect(store.manifest.shards.map((s) => ({ id: s.id, family: s.family, count: s.count })))
      .toEqual([{ id: 'library-01', family: 'Library', count: 2 }])
    expect(store.manifest.unit_order).toEqual([T18_LIB_1, T18_LIB_2])

    const progress = await readProgress(runDir)
    expect(progress.format).toBe('sharded')
    expect(progress.parsed.scenarios.map((s) => s.id)).toEqual([T18_LIB_1, T18_LIB_2])

    // Structural gate on the ASSEMBLED projection — synthetic source plan
    // supplies the oracles (validateProjection is pure).
    const sourcePlan = { scenarios: m.source_scenarios.map((s) => ({ id: s.id, steps: [{ action: 'open', expected: 'renders' }] })) }
    const gate = validateProjection(m, progress.parsed, sourcePlan)
    expect(gate).toEqual({ ok: true, violations: [] })
    rmSync(runDir, { recursive: true, force: true })
  })
})

describe('Task 18 — large v2 run: multiple families, multiple chunks in one family', () => {
  it('splits an over-cap family into multiple shards while unit_order stays the manifest-interleaved global order', async () => {
    const libUnits = Array.from({ length: 43 }, (_, i) => ({
      id: `scenario-${String(i + 1).padStart(3, '0')}--Library-Dashboard--view`,
      source_scenario_id: 'scenario-001', surface: 'Library-Dashboard', mode: 'view', kind: 'browser', coverage_depth: 'master',
    }))
    const biwebUnits = Array.from({ length: 2 }, (_, i) => ({
      id: `scenario-9${i}--BIWeb-Document--view`,
      source_scenario_id: 'scenario-001', surface: 'BIWeb-Document', mode: 'view', kind: 'browser', coverage_depth: 'master',
    }))
    // Interleave: 21 library, then both biweb, then the remaining 22 library —
    // physical shards group by family, unit_order must NOT.
    const units = [...libUnits.slice(0, 21), ...biwebUnits, ...libUnits.slice(21)]
    const m = {
      coverage_contract_version: 2,
      expected_counts: { browser_units: 45, checks: 0 },
      source_scenarios: [{ id: 'scenario-001', title: 'Bulk', priority: 'P2' }],
      execution_units: units, checks: [], dependencies: [],
    }
    const runDir = t18SeedRun(m)

    const store = await initializeProgressStore(runDir, {})
    expect(store.manifest.shards.map((s) => ({ id: s.id, count: s.count }))).toEqual([
      { id: 'library-01', count: 40 }, { id: 'library-02', count: 3 }, { id: 'biweb-01', count: 2 },
    ])
    expect(store.manifest.unit_order).toEqual(units.map((u) => u.id))

    // The assembled document re-interleaves blocks by unit_order, never by
    // physical (family-grouped) shard order.
    const progress = await readProgress(runDir)
    const assembledIds = extractUnitBlocks(progress.assembledText).map((b) => b.id)
    expect(assembledIds).toEqual(units.map((u) => u.id))
    rmSync(runDir, { recursive: true, force: true })
  })
})

describe('Task 18 — integrated chain: planner waves → sharded review → scoped rewrite → digest-bound approval → runtime', () => {
  // Every test here drives the SAME chain, so each builds its own run through
  // the rung of the ladder it needs instead of inheriting whatever the previous
  // test left behind. One shared run dir made these pass only in declaration
  // order: at --sequence.seed=4242 the scoped-rewrite test ran before the
  // partial-wave test that completes the plan, and both failed.
  const runDirs = []

  // Rung 1 — shards exist and wave 1's staging checkouts are open, nothing promoted yet.
  const runAtWave1 = async () => {
    const runDir = t18SeedRun()
    runDirs.push(runDir)
    return { runDir, wave1: await t18Drive(runProgressPlanningStage, runDir) }
  }

  // Rung 2 — every shard filled and promoted, so the test_plan stage is completed.
  const runWithCompletedPlan = async () => {
    const { runDir, wave1 } = await runAtWave1()
    for (const req of wave1.manifest.requests) t18FillSetup(req.dispatch.args.output_file)
    const settled = await t18Drive(runProgressPlanningStage, runDir)
    expect(settled.spawned).toBe(false)
    expect(settled.result.task.stages.test_plan.status).toBe('completed')
    return { runDir }
  }

  afterAll(() => {
    for (const dir of runDirs) rmSync(dir, { recursive: true, force: true })
  })

  it('wave 1 dispatches one bounded request per shard, each editing its own staging checkout', async () => {
    const { wave1 } = await runAtWave1()
    expect(wave1.spawned).toBe(true)
    expect(wave1.manifest.requests.map((r) => r.shard_id).sort()).toEqual(['biweb-01', 'library-01', 'webstation-01'])
    for (const r of wave1.manifest.requests) {
      expect(r.dispatch.args.output_file).toContain(join('.staging', 'test_progress'))
      expect(Buffer.byteLength(r.dispatch.args.task, 'utf8')).toBeLessThanOrEqual(64 * 1024)
    }
  })

  it('cross-shard dependency closure: webstation-01\'s prompt names the foreign library producer as a stub, not its content', async () => {
    const { wave1 } = await runAtWave1()
    const wsReq = t18RequestFor(wave1, 'shard_id', 'webstation-01')
    expect(wsReq.dispatch.args.task).toContain(`\`${T18_LIB_2}\` --(requires_artifact)--> \`${T18_WS}\``)
    expect(wsReq.dispatch.args.task).toContain('## Cross-Shard Endpoints')
    expect(wsReq.dispatch.args.task).toContain(`- \`${T18_LIB_2}\` (Library-Dashboard/edit, master)`)
    // The foreign unit's own editable scaffold stays out of this shard's prompt.
    expect(wsReq.dispatch.args.task).not.toContain(`<!-- unit: ${T18_LIB_2} -->`)
  })

  it('a partial wave resumes for ONLY missing/invalid shards; an oversized staged output is rejected without touching canon', async () => {
    const { runDir, wave1 } = await runAtWave1()
    // library-01: valid planner edit. biweb-01: never written (missing).
    // webstation-01: oversized staged output (invalid).
    t18FillSetup(t18RequestFor(wave1, 'shard_id', 'library-01').dispatch.args.output_file)
    writeFileSync(t18RequestFor(wave1, 'shard_id', 'webstation-01').dispatch.args.output_file, 'x'.repeat(65 * 1024))

    const before = t18ShardFiles(runDir)
    const wave2 = await t18Drive(runProgressPlanningStage, runDir)

    expect(wave2.spawned).toBe(true)
    expect(wave2.manifest.requests.map((r) => r.shard_id).sort()).toEqual(['biweb-01', 'webstation-01'])
    // The oversized staged shard never reached canon — webstation-01.md unchanged.
    const after = t18ShardFiles(runDir)
    expect(after['webstation-01.md']).toBe(before['webstation-01.md'])
    // library-01's valid edit WAS promoted.
    expect(after['library-01.md']).toContain('1. [ ] Open the fixture and prepare')

    // Complete the remaining two shards; the wave machine finishes the stage.
    t18FillSetup(t18RequestFor(wave2, 'shard_id', 'biweb-01').dispatch.args.output_file)
    t18FillSetup(t18RequestFor(wave2, 'shard_id', 'webstation-01').dispatch.args.output_file)
    const wave3 = await t18Drive(runProgressPlanningStage, runDir)
    expect(wave3.spawned).toBe(false)
    expect(wave3.result.task.stages.test_plan.status).toBe('completed')
  })

  // ── Sharded review: PASS everywhere except one shard, rewrite it ALONE ────
  function stageReviewResult(wave, targetId, verdict) {
    const req = t18RequestFor(wave, 'target_id', targetId)
    const hashes = JSON.parse(req.dispatch.args.task.match(/"input_hashes":\s*(\{[\s\S]*?\n\s*\})/)[1])
    const rubrics = targetId === 'header' ? headerApplicableRubrics() : localApplicableRubrics()
    const scores = Object.fromEntries(rubrics.map((r) => [r.id, verdict === 'PASS' ? 10 : 2]))
    const result = targetId === 'header'
      ? { target: { kind: 'header' }, input_hashes: hashes, scores, findings: [], verdict }
      : {
          target: { kind: 'shard', shard_id: targetId }, input_hashes: hashes, scores, verdict,
          findings: verdict === 'PASS' ? [] : [{ rubric_id: 'step_specificity', message: 'setup too vague', shard_id: targetId, unit_ids: [] }],
        }
    writeFileSync(req.dispatch.args.output_file, JSON.stringify(result))
  }

  it('one failed shard review produces ONE scoped rewrite, the planner rewrites that shard alone, and re-review re-dispatches only it', async () => {
    const { runDir } = await runWithCompletedPlan()
    const reviewWave = await t18Drive(runShardedReviewStage, runDir)
    expect(reviewWave.spawned).toBe(true)
    expect(reviewWave.manifest.requests.map((r) => r.target_id).sort()).toEqual(['biweb-01', 'header', 'library-01', 'webstation-01'])

    for (const target of ['header', 'library-01', 'biweb-01']) stageReviewResult(reviewWave, target, 'PASS')
    stageReviewResult(reviewWave, 'webstation-01', 'FAIL')

    const settled = await t18Drive(runShardedReviewStage, runDir)
    expect(settled.spawned).toBe(false)
    expect(settled.result.status).toBe('rewrite_required')
    expect(settled.result.rewriteRequests).toHaveLength(1)
    const rr = settled.result.rewriteRequests[0]
    expect(rr.shardId).toBe('webstation-01')
    expect(rr.requestedBy).toBe('review')

    // The rewrite request flows into the SAME wave machine — only that shard
    // is dispatched, carrying the review feedback.
    const before = t18ShardFiles(runDir)
    const rewriteWave = await t18Drive(runProgressPlanningStage, runDir, { rewriteRequests: [rr] })
    expect(rewriteWave.spawned).toBe(true)
    expect(rewriteWave.manifest.requests.map((r) => r.shard_id)).toEqual(['webstation-01'])
    expect(rewriteWave.manifest.requests[0].dispatch.args.task).toContain('## Previous Review Feedback')
    expect(rewriteWave.manifest.requests[0].dispatch.args.task).toContain('setup too vague')

    const stagingFile = rewriteWave.manifest.requests[0].dispatch.args.output_file
    writeFileSync(stagingFile, readFileSync(stagingFile, 'utf8').replace('Open the fixture and prepare', 'Open the editor via the artifact from the library run'))
    const done = await t18Drive(runProgressPlanningStage, runDir, { rewriteRequests: [rr] })
    expect(done.spawned).toBe(false)

    // Only the rewritten shard's canon moved.
    const after = t18ShardFiles(runDir)
    expect(after['library-01.md']).toBe(before['library-01.md'])
    expect(after['biweb-01.md']).toBe(before['biweb-01.md'])
    expect(after['webstation-01.md']).toContain('Open the editor via the artifact from the library run')

    // Re-review: satisfied PASS results are reused; ONLY the changed shard is re-dispatched.
    const rereview = await t18Drive(runShardedReviewStage, runDir)
    expect(rereview.spawned).toBe(true)
    expect(rereview.manifest.requests.map((r) => r.target_id)).toEqual(['webstation-01'])
    stageReviewResult(rereview, 'webstation-01', 'PASS')
    const passed = await t18Drive(runShardedReviewStage, runDir)
    expect(passed.spawned).toBe(false)
    expect(passed.result.status).toBe('passed')
  })

  it('gate violations route by ownership: a unit-scoped defect lands on its owning shard, source/internal defects in their own buckets', async () => {
    const { runDir } = await runAtWave1()
    const progress = await readProgress(runDir)
    const layout = { shards: progress.shards }
    const { shardDefects, sourceBlockers, internalDefects } = classifyGateViolations([
      { kind: 'wrong_fixture', detail: { unit_id: T18_WS, expected: 'QA-Dash', actual: '(none)' } },
      { kind: 'unresolved_oracle', detail: { source_scenario_id: 'scenario-002' } },
      { kind: 'count_mismatch', detail: { of: 'checks', expected: 5, actual: 4 } },
    ], layout)
    expect(shardDefects).toHaveLength(1)
    expect(shardDefects[0].shardId).toBe('webstation-01')
    expect(sourceBlockers).toHaveLength(1)
    expect(internalDefects).toHaveLength(1)
  })

  it('approval is digest-bound: the manifest publishes an immutable snapshot, and approval completes against that exact digest', async () => {
    const { runDir } = await runWithCompletedPlan()
    // Precondition: test_plan + review completed. The stage functions above
    // return completed state to their CALLER (stageHandlerRun.mjs persists it);
    // this harness drives stages directly, so persist the completions here.
    const taskPath = join(runDir, 'task.json')
    const task = JSON.parse(readFileSync(taskPath, 'utf8'))
    for (const stage of ['test_plan', 'review']) {
      task.stages[stage] = { ...task.stages[stage], status: 'completed' }
    }
    writeFileSync(taskPath, JSON.stringify(task))

    const approvalWave = await t18Drive(runProgressApprovalStage, runDir)
    expect(approvalWave.spawned).toBe(true)
    const m = approvalWave.manifest
    expect(m.type).toBe('user_plan_approval')
    expect(m.snapshot_path).toContain(join('derived', 'test_progress.'))
    expect(existsSync(m.snapshot_path)).toBe(true)
    const progress = await readProgress(runDir)
    expect(m.snapshot_sha256).toBe(sha256Bytes(progress.assembledText))
    // The published snapshot IS the assembled canonical projection, immutable.
    expect(readFileSync(m.snapshot_path, 'utf8')).toBe(progress.assembledText)

    writeFileSync(join(runDir, 'user_approval_result.json'), JSON.stringify({ approved: true, snapshot_sha256: m.snapshot_sha256 }))
    const approved = await t18Drive(runProgressApprovalStage, runDir)
    expect(approved.spawned).toBe(false)
    expect(approved.result.task.stages.user_plan_approval.status).toBe('completed')
    expect(approved.result.task.user_plan_approved_snapshot_sha256).toBe(m.snapshot_sha256)
  })

  it('runtime tick + reconcile after approval: a unit mutation touches ONLY its owning shard and the derived summary follows', async () => {
    const { runDir } = await runWithCompletedPlan()
    const before = t18ShardFiles(runDir)
    const tick = await mutateProgressUnit(runDir, T18_LIB_1, 'runtime', (text) => text
      .replace('**Status:** ⏳ Pending', '**Status:** ✅ Pass')
      .replace('- [ ] `chk-001a`', '- [x] `chk-001a`'))
    expect(tick.changed).toBe(true)
    expect(tick.shardId).toBe('library-01')

    const after = t18ShardFiles(runDir)
    expect(after['biweb-01.md']).toBe(before['biweb-01.md'])
    expect(after['webstation-01.md']).toBe(before['webstation-01.md'])
    expect(after['library-01.md']).not.toBe(before['library-01.md'])

    // Reconcile: the repository read derives the summary from live statuses —
    // never from a persisted block.
    const progress = await readProgress(runDir)
    expect(progress.parsed.status_summary).toEqual({
      total: 5, completed: 1, failed: 0, blocked: 0, no_result: 0, skipped: 0, pending: 4,
    })
    expect(progress.assembledText).toContain('## Status Summary\n- Total: 5\n- Completed: 1')
    const unit = progress.parsed.scenarios.find((s) => s.id === T18_LIB_1)
    expect(unit.checks.find((c) => c.check_id === 'chk-001a').status).toBe('pass')

    // Determinism: an identical repeated mutation is a byte-identical no-op.
    const again = await mutateProgressUnit(runDir, T18_LIB_1, 'runtime', (text) => text)
    expect(again.changed).toBe(false)
  })
})

describe('Task 18 — v1 runs stay monolithic (no canonical machinery ever engages)', () => {
  it('a v1 monolith reads as format legacy, never gains a canonical directory, and the sharded store refuses to mutate it', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'v1-'))
    const v1Text = '# Test Progress — V1\n\n### scenario-01 — Login (P1)\n**Status:** ⏳ Pending\n**Steps:**\n1. [ ] open\n'
    writeFileSync(join(runDir, 'test_progress.md'), v1Text)

    const progress = await readProgress(runDir)
    expect(progress.format).toBe('legacy')
    expect(progress.assembledText).toBe(v1Text)

    await expect(mutateProgressUnit(runDir, 'scenario-01', 'runtime', (t) => t))
      .rejects.toMatchObject({ code: 'PROGRESS_V1_MONOLITH' })
    // No v2 manifest -> the canonical store cannot even be initialized for it.
    await expect(initializeProgressStore(runDir, {})).rejects.toMatchObject({ code: 'PROGRESS_VALIDATION_CONTEXT_MISSING' })
    expect(existsSync(join(runDir, 'test_progress'))).toBe(false)
    rmSync(runDir, { recursive: true, force: true })
  })
})

describe('Task 18 — both object aggregate schemas land canonical and feed the progress header', () => {
  it('legacy flat schema: installObjectsManifest builds a canonical directory whose aggregate feeds Prerequisites', async () => {
    const runDir = t18SeedRun()
    rmSync(join(runDir, 'objects_to_create.json'))
    await installObjectsManifest(runDir, T18_OBJECTS, { expectedFormat: 'missing' })
    expect(existsSync(join(runDir, 'objects_to_create', 'manifest.json'))).toBe(true)
    expect(await readObjectsManifest(runDir)).toMatchObject({ strategy_objects: [{ name: 'QA-Dash' }] })

    const store = await initializeProgressStore(runDir, {})
    expect(store.headerText).toContain('**Strategy objects:** QA-Dash')
    rmSync(runDir, { recursive: true, force: true })
  })

  it('sub-object-v1 matrix schema: canonical directory + matrix-shaped Prerequisites', async () => {
    const runDir = t18SeedRun()
    rmSync(join(runDir, 'objects_to_create.json'))
    const matrix = {
      schema_version: 'sub-object-v1',
      objects: [{ id: 'DB1', type: 'dashboard', name: 'QA-Matrix-Dash', status: 'pending', created: false }],
      chapters: [{
        n: 1, name: 'Chapter 1', kind: 'content', scope: 'chapter',
        pages: [{ id: '1.1', label: 'Page', placement: 'main', layout: 'grid', operations: ['create'], objects: ['DB1'] }],
      }],
    }
    await installObjectsManifest(runDir, matrix, { expectedFormat: 'missing' })
    expect(existsSync(join(runDir, 'objects_to_create', 'manifest.json'))).toBe(true)
    expect(await readObjectsManifest(runDir)).toEqual(matrix)

    const store = await initializeProgressStore(runDir, {})
    expect(store.headerText).toContain('**Dashboard:** QA-Matrix-Dash (id DB1)')
    rmSync(runDir, { recursive: true, force: true })
  })
})

describe('Task 18 — final boundary enforcement', () => {
  const LIB_ROOT = resolve(SCRIPT_DIR, '..', 'lib')

  function listMjs(dir, base = dir) {
    const out = []
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) out.push(...listMjs(full, base))
      else if (entry.isFile() && entry.name.endsWith('.mjs')) out.push(full.slice(base.length + 1))
    }
    return out
  }

  // The transitional allowlist MECHANISMS (Increment 1's TRANSITIONAL_OUTPUT_*
  // and TRANSITIONAL_REVIEW_* seams) were removed ENTIRELY when they emptied
  // (Tasks 13/14) — the final release assertion is mechanism-ABSENCE, not an
  // empty Set: no production module may reference either identifier at all.
  it('the transitional output/review allowlist mechanisms are gone from production code entirely', () => {
    const offenders = listMjs(LIB_ROOT)
      .filter((rel) => /TRANSITIONAL_(OUTPUT|REVIEW)/.test(readFileSync(join(LIB_ROOT, rel), 'utf8')))
    expect(offenders).toEqual([])
    expect(readFileSync(resolve(SCRIPT_DIR, '..', 'run.sh'), 'utf8')).not.toMatch(/TRANSITIONAL_(OUTPUT|REVIEW)/)
  })

  // Only the permanent repository/migrator allowlist may construct a legacy
  // artifact path. This intentionally re-derives a MINIMAL version of
  // repositoryBoundary.test.mjs's path-directive scan (quoted literal or
  // path-separator adjacency, outside comments) rather than importing it — the
  // release gate and the per-increment gate must not be able to drift together.
  const PERMANENT_ALLOWLIST = new Set([
    'progress-tracking/progressRepository.mjs',
    'progress-tracking/progressStore.mjs',
    'object-provisioning/objectsRepository.mjs',
    'run-artifacts/migrateRunArtifacts.mjs',
    'run-artifacts/migrateObjectsArtifact.mjs',
    'run-artifacts/migrateProgressArtifact.mjs',
    'review/shardedReviewStage.mjs',
  ])

  function hasPathDirective(text, name) {
    let idx = text.indexOf(name)
    while (idx !== -1) {
      const lineStart = text.lastIndexOf('\n', idx) + 1
      const prefix = text.slice(lineStart, idx).trimStart()
      const isComment = prefix.startsWith('//') || prefix.startsWith('*') || prefix.startsWith('/**')
      if (!isComment) {
        const before = text[idx - 1]
        const afterRaw = text[idx + name.length]
        const after = (afterRaw === '\\' && text[idx + name.length + 1] === '`') ? '`' : afterRaw
        if (before === '/' || (["'", '"', '`'].includes(before) && before === after)) return true
      }
      idx = text.indexOf(name, idx + name.length)
    }
    return false
  }

  it('every production file constructing a legacy artifact path is in the permanent repository/migrator allowlist', () => {
    const offenders = listMjs(LIB_ROOT).filter((rel) => {
      if (PERMANENT_ALLOWLIST.has(rel)) return false
      const text = readFileSync(join(LIB_ROOT, rel), 'utf8')
      return ['test_progress.md', 'objects_to_create.json', 'review_result.md'].some((name) => hasPathDirective(text, name))
    })
    expect(offenders).toEqual([])
  })

  it('the progress migrator itself exists and is allowlisted (release completeness)', () => {
    expect(existsSync(join(LIB_ROOT, 'run-artifacts', 'migrateProgressArtifact.mjs'))).toBe(true)
  })
})
