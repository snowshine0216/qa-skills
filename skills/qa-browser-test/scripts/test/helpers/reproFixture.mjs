// Test-only: build a minimal hermetic qa-browser-test run dir on disk so
// runReproReport can be exercised without a real browser run.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const TEST_PROGRESS = `# Test Progress — BCIN-8099

## Scenarios

<!-- sid: scenario-01 -->
### scenario-01 — A passing scenario (P1)
**Status:** ✅ Passed
**Uses:** RPT_IntelligentCube
**Steps:**
1. [x] Sign in to Library
**Expected:** works.

<!-- sid: scenario-11 -->
### scenario-11 — Cube browse/drill/filter parity (P1)
**Status:** ❌ Failed
**Uses:** RPT_IntelligentCube
**Steps:**
1. [x] Sign in to Library as mstr1
2. [x] Open cubeReport in tree presentation
3. [!] Data Explorer drill to elements
4. [ ] Multi-select element rows
5. [!] Add one element to the Report Filter
**Expected:** all browse/drill/filter behaviors match the normal-report arm.

<!-- sid: scenario-79 -->
### scenario-79 — Blocked dependency scenario (P2)
**Status:** 🚫 Blocked
**Uses:** RPT_IntelligentCube
**Steps:**
1. [x] Sign in to Library as mstr1
2. [🚫] Open blocked report dependency
3. [ ] Verify report renders
**Expected:** report renders with full data.
`

const OBJECTS = {
  strategy_objects: [
    { name: 'RPT_IntelligentCube', object_type: 'report', target_location: '/Shared Reports/BCIN-8099/', object_id: '906D1E304A42A1F05BAE2A93BB4907DE', created: true },
  ],
  standalone_files: [],
}

const ENV = {
  envs: { library: { urls: { default: 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary' }, users: { admin: { user: 'mstr1', pass_env: 'QA_LIBRARY_ADMIN_PASS' } } } },
  project: 'BCIN-8099', headless: true,
}

const RESULT_11 = {
  scenario_id: 'scenario-11', status: 'fail', steps_total: 5, steps_pass: 2,
  knowledge_required: 'cube editor model on 26.07',
  observations: ['Step 3 FAIL: flat attrs; session token ?authToken=LEAKME on the URL'],
  errors: [
    { component: 'step-3', code: 'OPERATION_ABSENT', detail: 'flat attrs', message: 'no drill', screenshot: 'scenarios/scenario-11/attempts/1/screenshots/005-cube-attr-no-element-drill.png' },
    { component: 'step-5', code: 'UI_CONTROL_ABSENT', detail: 'no report filter', message: 'parity fails', screenshot: 'scenarios/scenario-11/attempts/1/screenshots/010-view-filter-element-chip-committed.png' },
  ],
}

const RESULT_79 = {
  scenario_id: 'scenario-79', status: 'blocked', steps_total: 3, steps_pass: 1,
  knowledge_required: '',
  observations: ['Blocked at step 2: dependency not available'],
  errors: [
    { component: 'step-2', code: 'DEPENDENCY_BLOCKED', detail: 'prerequisite object unavailable', message: 'blocked by dependency', screenshot: 'scenarios/scenario-79/attempts/1/screenshots/001-blocked-dependency.png' },
  ],
}

export function makeRunDirFixture(baseDir, { runId, scenarios }) {
  const runDir = join(baseDir, runId)
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'task.json'), JSON.stringify({ run_id: runId, scenarios }), 'utf8')
  writeFileSync(join(runDir, 'test_progress.md'), TEST_PROGRESS, 'utf8')
  writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify(OBJECTS), 'utf8')
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify(ENV), 'utf8')
  writeFileSync(join(runDir, 'final_report.md'), '## Failures\n### Code: OPERATION_ABSENT\n**Root cause: cube divergence (scenario-11)**\n', 'utf8')
  for (const s of scenarios) {
    const sd = join(runDir, 'scenarios', s.id)
    mkdirSync(sd, { recursive: true })
    if (s.id === 'scenario-11') {
      writeFileSync(join(sd, 'result.json'), JSON.stringify(RESULT_11), 'utf8')
      const shots = join(sd, 'attempts', '1', 'screenshots')
      mkdirSync(shots, { recursive: true })
      writeFileSync(join(shots, '005-cube-attr-no-element-drill.png'), 'PNG', 'utf8')
      writeFileSync(join(shots, '010-view-filter-element-chip-committed.png'), 'PNG', 'utf8')
    } else if (s.id === 'scenario-79') {
      writeFileSync(join(sd, 'result.json'), JSON.stringify(RESULT_79), 'utf8')
      const shots = join(sd, 'attempts', '1', 'screenshots')
      mkdirSync(shots, { recursive: true })
      writeFileSync(join(shots, '001-blocked-dependency.png'), 'PNG', 'utf8')
    } else {
      writeFileSync(join(sd, 'result.json'), JSON.stringify({ scenario_id: s.id, status: s.status, steps_total: 1, steps_pass: 1, observations: [], errors: [] }), 'utf8')
    }
  }
  return runDir
}
