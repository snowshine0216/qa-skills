// Disk fixture for the S5.3 campaign-report I/O tests: one feature root with three
// runs/ entries (two active, one stamped invalidated), one unparsable run, and one
// hand-moved feature-level `invalidated-review-*` dir. Mirrors the pure fixture in
// campaignReport.test.mjs so the I/O layer can be asserted against the same rows.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { installObjectsManifest } from '../../../lib/object-provisioning/objectsRepository.mjs'

export const U1 = 'scenario-01--Library-Report--authoring'
export const U2 = 'scenario-02--Library-Report--authoring'
export const U3 = 'scenario-03--Library-Report--authoring'
export const RUN_A = '20260917T010000Z-aaaaaaaa'
export const RUN_B = '20260917T020000Z-bbbbbbbb'
export const RUN_C = '20260917T030000Z-cccccccc'
export const RUN_BROKEN = '20260917T040000Z-dddddddd'
export const LEGACY_DIR = 'invalidated-review-20260910T000000Z-deadbeef'
export const SHA_A = 'a'.repeat(64)
export const SHA_B = 'b'.repeat(64)

const unit = (id, source) => ({ id, source_scenario_id: source, surface: 'Library-Report', mode: 'authoring', kind: 'browser' })

export const MANIFEST = {
  coverage_contract_version: 2,
  source_scenarios: [
    { id: 'scenario-01', title: 'Edit keeps prompt answers' },
    { id: 'scenario-02', title: 'Save As overwrite' },
    { id: 'scenario-03', title: 'Subscribe' },
  ],
  execution_units: [unit(U1, 'scenario-01'), unit(U2, 'scenario-02'), unit(U3, 'scenario-03')],
  checks: [{ unit_id: U2, fixture_name: 'RPT_NormalObjectPrompt__x02' }],
}

const segment = (index, addedIds) => ({
  index, expression: addedIds.join(','), selector: { kind: 'ids', value: addedIds },
  selected_ids: addedIds, added_ids: addedIds, added_scenario_ids: addedIds.map((id) => id.split('--')[0]),
})

const scopeOf = (segments) => {
  const selected = segments.flatMap((s) => s.added_ids)
  return {
    schema_version: 1, expression: selected.join(','), selector: { kind: 'ids', value: selected },
    selected_ids: selected, excluded_ids: [], segments,
  }
}

const writeJsonFile = (path, value) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)

function writeUnit(runDir, unitId, { status, completed_at = null, meta = null }) {
  const dir = join(runDir, 'scenarios', unitId)
  mkdirSync(dir, { recursive: true })
  writeJsonFile(join(dir, 'result.json'), {
    scenario_id: unitId, status, steps_pass: 1, steps_total: 1, observations: [],
    ...(completed_at ? { completed_at } : {}),
  })
  if (meta) writeJsonFile(join(dir, 'meta.json'), meta)
}

async function writeRun(runsDir, runId, { run, task, scope, manifest = MANIFEST, planSha, units }) {
  const runDir = join(runsDir, runId)
  mkdirSync(runDir, { recursive: true })
  writeJsonFile(join(runDir, 'task.json'), task)
  writeJsonFile(join(runDir, 'run.json'), run)
  if (scope) writeJsonFile(join(runDir, 'execution_scope.json'), scope)
  if (manifest) writeJsonFile(join(runDir, 'coverage_execution_manifest.json'), manifest)
  if (planSha) {
    await installObjectsManifest(runDir, {
      source_plan_sha256: planSha, strategy_objects: [], standalone_files: [],
    }, { expectedFormat: 'missing' })
  }
  for (const [unitId, spec] of Object.entries(units)) writeUnit(runDir, unitId, spec)
  return runDir
}

const taskOf = (status, ids) => ({ run_id: 'BCIN-S5', status, scenarios: ids.map((id) => ({ id, title: null, status: 'pass' })) })

/** Seeds `<tmp>/BCIN-S5/{runs/{A,B,C,broken},invalidated-review-*}`; returns the paths. */
export async function seedCampaignFeature({ prefix = 'qbt-s5-campaign-' } = {}) {
  const tmp = mkdtempSync(join(tmpdir(), prefix))
  const featureRoot = join(tmp, 'BCIN-S5')
  const runsDir = join(featureRoot, 'runs')
  mkdirSync(runsDir, { recursive: true })

  const runDirA = await writeRun(runsDir, RUN_A, {
    run: { run_id: 'BCIN-S5', started_at: '2026-09-17T01:00:00.000Z', finalized_at: '2026-09-17T01:30:00.000Z', strategy_test_run_dir: '/st/a' },
    task: taskOf('completed', [U1, U2]),
    scope: scopeOf([segment(1, [U1, U2])]),
    planSha: SHA_A,
    units: {
      [U1]: { status: 'pass', completed_at: '2026-09-17T01:10:00.000Z' },
      [U2]: { status: 'fail', completed_at: '2026-09-17T01:11:00.000Z' },
    },
  })
  // B is still in_progress ON DISK — the `current` override test completes it in memory.
  const runDirB = await writeRun(runsDir, RUN_B, {
    run: { run_id: 'BCIN-S5', started_at: '2026-09-17T02:00:00.000Z', finalized_at: null, strategy_test_run_dir: '/st/b' },
    task: taskOf('in_progress', [U1, U3]),
    scope: scopeOf([segment(1, [U1]), segment(2, [U3])]),
    planSha: SHA_A,
    units: {
      [U1]: { status: 'pass', completed_at: '2026-09-17T02:10:00.000Z' },
      // No completed_at on the result: the instant must come from meta.json.
      [U3]: { status: 'blocked', meta: { unit_id: U3, completed_at: '2026-09-17T02:30:00.000Z', orchestrator_completed_at: '2026-09-17T02:31:00.000Z' } },
    },
  })
  const marker = { at: '2026-09-17T03:20:00.000Z', reason: 'fixture revised', sha256: 'c'.repeat(64), reason_file: 'reason.md' }
  const runDirC = await writeRun(runsDir, RUN_C, {
    run: { run_id: 'BCIN-S5', started_at: '2026-09-17T03:00:00.000Z', finalized_at: marker.at, invalidated: marker, strategy_test_run_dir: '/st/c' },
    task: { ...taskOf('invalidated', [U2]), invalidated_at: marker.at },
    scope: scopeOf([segment(1, [U2])]),
    planSha: SHA_B,
    units: { [U2]: { status: 'pass', completed_at: '2026-09-17T03:10:00.000Z' } },
  })
  const runDirBroken = join(runsDir, RUN_BROKEN)
  mkdirSync(runDirBroken, { recursive: true })
  writeFileSync(join(runDirBroken, 'task.json'), '{ broken')
  writeJsonFile(join(runDirBroken, 'run.json'), { run_id: 'BCIN-S5', started_at: '2026-09-17T04:00:00.000Z' })

  const legacyDir = join(featureRoot, LEGACY_DIR)
  mkdirSync(legacyDir, { recursive: true })
  writeFileSync(join(legacyDir, 'MOVED.md'), 'moved\n')

  return { tmp, featureRoot, runsDir, runDirA, runDirB, runDirC, runDirBroken, legacyDir }
}
