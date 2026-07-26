// Test-only: build a minimal hermetic coverage-contract v3 qa-browser-test run dir on
// disk so runReproReport can be exercised against a v3 "enforce" run without a real
// browser run. Shape modeled on the real BCIN-8194 output (coverage_execution_manifest.json
// top-level keys, execution_units, checks, campaigns) — see executionContractV3.mjs's
// buildV3Manifest / masterUnitOf and v3ExecutionRuntime.mjs's V3_JOURNAL_FILENAME.
// Deliberately NEVER writes test_progress.md — a v3 "enforce" run never creates one.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const ENV = {
  envs: { library: { urls: { default: 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary' }, users: { admin: { user: 'mstr1', pass_env: 'QA_LIBRARY_ADMIN_PASS' } } } },
  project: 'BCIN-TEST', headless: true,
}

function campaignOf({ id, displayId, priority, fixture, title, surface, mode, checkId, action, oracle }) {
  return {
    id, display_id: displayId, priority, risk_refs: [], fixture, fixture_binding: 'bound',
    setup_ref: 'CS-1', route: 'browser', status: 'pending', scenario_titles: [title],
    required_initial_state: [], state_mutations: [], reset_strategy: { kind: 'restore_fixture', evidence_ref: 'setup/CS-1' },
    idempotent: false, depends_on: [], must_run_in_order: false,
    master: { surface, mode, selection_reason: 'sole candidate coordinate', rejected_coordinates: [] },
    canaries: [],
    checks: [{ id: checkId, display_id: 'CHK-1', action_kind: 'input-and-apply', oracle_kind: 'membership', action, oracle, values: [] }],
  }
}

function masterUnitOf(campaign) {
  return {
    unit_id: `${campaign.id}:master`, campaign_id: campaign.id, display_id: `${campaign.display_id}:master`,
    role: 'master', canary_kind: null, unlock_when: null,
    surface: campaign.master.surface, mode: campaign.master.mode, priority: campaign.priority, route: campaign.route,
    fixture: campaign.fixture, check_ids: campaign.checks.map((c) => c.id), depends_on_campaigns: [],
    initial_status: 'pending',
  }
}

function flatCheckOf(campaign) {
  return campaign.checks.map((c) => ({
    check_id: c.id, campaign_id: campaign.id, action: c.action, oracle: c.oracle,
    action_kind: c.action_kind, oracle_kind: c.oracle_kind, values: c.values,
    fixture_name: campaign.fixture, priority: campaign.priority,
  }))
}

function taskScenarioOf(unit, status) {
  return {
    id: unit.unit_id, title: `${unit.display_id} ${unit.role}`, priority: unit.priority, status,
    testable: false,
    steps: unit.check_ids.map((id) => ({ action: `action-for-${id}`, expected_result: `oracle-for-${id}`, blocking: true, check_id: id })),
    depends_on: [],
    v3: { campaign_id: unit.campaign_id, role: unit.role, canary_kind: unit.canary_kind, surface: unit.surface, mode: unit.mode, fixture: unit.fixture, check_ids: [...unit.check_ids] },
  }
}

// campaigns: array of { id, displayId, priority, fixture, title, surface, mode, checkId, action, oracle, status: 'fail'|'blocked'|'pass', reason }
export function makeV3RunDirFixture(baseDir, { runId, campaigns }) {
  const runDir = join(baseDir, runId)
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify(ENV), 'utf8')
  writeFileSync(join(runDir, 'final_report.md'), '## Failures\n### Code: OPERATION_ABSENT\n**Root cause: v3 sample (campaign)**\n', 'utf8')

  const campaignDefs = campaigns.map(campaignOf)
  const units = campaignDefs.map(masterUnitOf)
  const checks = campaignDefs.flatMap(flatCheckOf)

  const manifest = {
    coverage_contract_version: 3,
    execution_contract_schema_version: 1,
    feature_id: runId,
    plan_sha256: 'deadbeef',
    campaigns: campaignDefs,
    execution_units: units,
    checks,
    knowledge_feedback: [],
    expected_counts: { campaigns: campaignDefs.length, units: units.length, checks: checks.length },
    content_hash: 'test-content-hash',
  }
  writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifest), 'utf8')

  const events = campaigns.map((c, i) => ({
    unit_id: units[i].unit_id,
    status: c.status === 'pass' ? 'pass' : c.status,
    reason: c.status === 'pass' ? null : (c.reason ?? 'product_assertion'),
    evidence: { observations: [`observed ${c.status} for ${units[i].unit_id}`] },
    ts: '2026-07-25T09:00:00.000Z',
  }))
  writeFileSync(join(runDir, 'coverage_v3_unit_journal.json'), JSON.stringify({ events, paused: false }), 'utf8')

  const scenarios = campaigns.map((c, i) => taskScenarioOf(units[i], c.status))
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: runId, scenarios }), 'utf8')

  for (const [i, c] of campaigns.entries()) {
    if (c.status === 'pass') continue // only fail/blocked units get read by runReproReport
    const unit = units[i]
    const sd = join(runDir, 'scenarios', unit.unit_id)
    mkdirSync(sd, { recursive: true })
    const errorCode = c.status === 'blocked' ? 'DEPENDENCY_BLOCKED' : 'OPERATION_ABSENT'
    const shots = join(sd, 'attempts', '1', 'screenshots')
    mkdirSync(shots, { recursive: true })
    const screenshotName = `001-${c.status}.png`
    writeFileSync(join(shots, screenshotName), 'PNG', 'utf8')
    const result = {
      scenario_id: unit.unit_id, status: c.status, failure_kind: c.reason ?? 'product_assertion',
      steps_total: 1, steps_pass: 0, knowledge_required: '',
      observations: [`observed ${c.status} for ${unit.unit_id}`],
      errors: [{
        component: 'step-1', code: errorCode, detail: `${c.status} detail`, message: `${c.status} message`,
        screenshot: `scenarios/${unit.unit_id}/attempts/1/screenshots/${screenshotName}`,
        captured_at: '2026-07-25T09:00:00.000Z',
      }],
    }
    writeFileSync(join(sd, 'result.json'), JSON.stringify(result), 'utf8')
  }

  return runDir
}
