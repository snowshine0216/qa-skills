import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { admitReproScenarioResults, authoringSiblingIds } from '../../lib/run-reporting/reproResultAdmission.mjs'
import { derivedObjectsForUnit } from '../../lib/run-reporting/derivedObjects.mjs'
import { runReproReport } from '../../lib/run-reporting/reproReportBuilder.mjs'

const AUTHORING_ID = 'scenario-19--Library-Report--authoring'
const CONSUMPTION_ID = 'scenario-19--Library-Report--consumption'
const COPY_OID = '4B7D44C95A4C3E2A076E0A908D669367'
const SOURCE_OID = 'A96F8571B141867BB1FD65AA35EC3D63'
const SAVE_AS_OBSERVED = `name RPT_S40_AddRF_Tgt; POST /api/model/reports/${SOURCE_OID}/instances/saveAs => 201 overwrite:true; href .../${COPY_OID}/edit`

const ENV = {
  envs: {
    library: {
      urls: { default: 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary' },
      users: { admin: { user: 'mstr1', pass_env: 'QA_LIBRARY_ADMIN_PASS' } },
    },
  },
  project: 'BCIN-9446',
  headless: true,
}

const OBJECTS = {
  strategy_objects: [{
    name: 'RPT_S40_AddRF_Tgt',
    object_type: 'report',
    target_location: '/Shared Reports/BCIN-9446/',
  }],
  standalone_files: [],
}

const TASK_SCENARIOS = [
  { id: AUTHORING_ID, status: 'pass' },
  { id: CONSUMPTION_ID, status: 'fail' },
]

function progressMarkdown() {
  return `# Test Progress — BCIN-9446

<!-- coverage_contract_version: 2 -->

## Scenarios

<!-- unit: ${AUTHORING_ID} -->
### ${AUTHORING_ID} — Add RF overwrite (Library-Report/authoring)
**Status:** ✅ Passed
**Fixture:** RPT_S40_AddRF_Tgt
**Checks:**
- [x] \`check_s40_auth\` Save As overwrite
**Expected:** overwrite target exists.

<!-- unit: ${CONSUMPTION_ID} -->
### ${CONSUMPTION_ID} — Add RF overwrite (Library-Report/consumption)
**Status:** ❌ Failed
**Fixture:** RPT_S40_AddRF_Tgt
**Depends on:** ${AUTHORING_ID}
**Checks:**
- [!] \`check_s40_cons\` Open overwrite target
**Expected:** consumption opens the overwrite target.
`
}

function authoringResult() {
  return {
    scenario_id: AUTHORING_ID,
    status: 'pass',
    steps_total: 1,
    steps_pass: 1,
    observations: [],
    errors: [],
    verification: [{ observed: SAVE_AS_OBSERVED }],
  }
}

function consumptionResult() {
  return {
    scenario_id: CONSUMPTION_ID,
    status: 'fail',
    steps_total: 1,
    steps_pass: 0,
    observations: ['consumption did not record a copyOid'],
    errors: [{ component: 'step-1', code: 'OPERATION_ABSENT', detail: 'no copy', message: 'no derived object' }],
  }
}

function writeUnitResult({ runDir, id, result }) {
  const unitDir = join(runDir, 'scenarios', id)
  mkdirSync(unitDir, { recursive: true })
  writeFileSync(join(unitDir, 'result.json'), JSON.stringify(result), 'utf8')
}

function makeSiblingJoinRunDir(baseDir) {
  const runDir = join(baseDir, 'BCIN-9446')
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: 'BCIN-9446', scenarios: TASK_SCENARIOS }), 'utf8')
  writeFileSync(join(runDir, 'test_progress.md'), progressMarkdown(), 'utf8')
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify(OBJECTS), 'utf8')
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify(ENV), 'utf8')
  writeUnitResult({ runDir, id: AUTHORING_ID, result: authoringResult() })
  writeUnitResult({ runDir, id: CONSUMPTION_ID, result: consumptionResult() })
  return runDir
}

function selectedFailBlocked(scenarios) {
  return scenarios.filter((scenario) => scenario.status === 'fail' || scenario.status === 'blocked')
}

let dir
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'repro-admit-')) })
afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

describe('authoringSiblingIds', () => {
  it('maps consumption ids to authoring siblings, de-duplicates, and skips ids already selected', () => {
    expect(authoringSiblingIds([CONSUMPTION_ID, 'scenario-20--Library-Report--consumption', AUTHORING_ID]))
      .toEqual(['scenario-20--Library-Report--authoring'])
    expect(authoringSiblingIds([CONSUMPTION_ID, CONSUMPTION_ID])).toEqual([AUTHORING_ID])
    expect(authoringSiblingIds(['scenario-11'])).toEqual([])
  })
})

describe('admitReproScenarioResults — passing authoring sibling join', () => {
  it('loads the passing authoring result for inheritance without adding it to fail/blocked dossiers', async () => {
    const runDir = makeSiblingJoinRunDir(dir)
    const { resultsById, reportScenarios } = await admitReproScenarioResults({
      runDir,
      taskScenarios: TASK_SCENARIOS,
      selectedScenarios: selectedFailBlocked(TASK_SCENARIOS),
    })
    const derived = derivedObjectsForUnit({
      result: resultsById.get(CONSUMPTION_ID),
      siblingResults: resultsById,
      unitId: CONSUMPTION_ID,
    })
    expect(selectedFailBlocked(reportScenarios).map((scenario) => scenario.id)).not.toContain(AUTHORING_ID)
    expect(derived[0].provenance).toBe('inferred')
    expect(derived[0].object_id).toBe(COPY_OID)
  })
})

describe('runReproReport — consumption inherits Save As from a passing authoring sibling', () => {
  it('omits the passing authoring unit from sidecar scenarios and infers the overwrite oid', async () => {
    const runDir = makeSiblingJoinRunDir(dir)
    await runReproReport({ runId: 'BCIN-9446', runDir })
    const sidecar = JSON.parse(readFileSync(join(runDir, 'reverification_data.json'), 'utf8'))
    expect(sidecar.scenarios.map((scenario) => scenario.scenario_id)).not.toContain(AUTHORING_ID)
    expect(sidecar.scenarios[0].derived_objects[0].provenance).toBe('inferred')
    expect(sidecar.scenarios[0].derived_objects[0].object_id).toBe(COPY_OID)
  })
})
