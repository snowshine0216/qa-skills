import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  isCoverageContractV2,
  generateCoverageExecutionManifest,
} from '../../lib/coverage-contract/manifestGeneration.mjs'
import { freezeManifest } from '../../lib/coverage-contract/manifestFreeze.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'

// v2 fixture: one scenario declaring Applies to: (authoring + consumption) and
// Iterates: metric-data-type = Date; String — the exact grammar Task 1/2 produce.
const V2_PLAN_MD = `Metric Data Type QA Plan
- Formatting
    - Metric formatting
        - <P1> Metric data type renders correctly
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - Iterates: metric-data-type = Date; String
                - Given a report with a Date metric
                    - Then it renders formatted
`

// v1 fixture: no Applies to:/Iterates: declarations at all.
const V1_PLAN_MD = `Legacy QA Plan
- Formatting
    - Metric formatting
        - <P1> Metric renders correctly
            - Given a report
                - Then it renders
`

function seedRunDir(runDir, { planMd, objectsToCreate }) {
  mkdirSync(join(runDir, 'context'), { recursive: true })
  writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), planMd)
  writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify({ project: 'R', envs: {} }))
  if (objectsToCreate) {
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify(objectsToCreate))
  }
}

const LEGACY = { QA_CLARIFICATION_LEGACY: '1' }

const V2_OBJECTS_TO_CREATE = {
  standalone_files: [],
  strategy_objects: [
    { name: 'QA-MetricType-Report', covers_iterates: [{ dimension: 'metric-data-type', values: ['Date', 'String'] }] },
  ],
  iteration_fixture_bindings: [
    { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report' },
    { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'String', fixture_name: 'QA-MetricType-Report' },
  ],
}

describe('generateCoverageExecutionManifest (Stage 2 -> Stage 3 boundary)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'coverage-manifest-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('writes coverage_execution_manifest.json with coverage_contract_version 2 and a content_hash for a v2 run', async () => {
    seedRunDir(runDir, { planMd: V2_PLAN_MD, objectsToCreate: V2_OBJECTS_TO_CREATE })

    const manifest = await generateCoverageExecutionManifest(runDir, LEGACY)

    expect(manifest.coverage_contract_version).toBe(2)
    expect(manifest.content_hash).toMatch(/^[0-9a-f]{64}$/)

    const manifestPath = join(runDir, 'coverage_execution_manifest.json')
    expect(existsSync(manifestPath)).toBe(true)
    const onDisk = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(onDisk.coverage_contract_version).toBe(2)
    expect(onDisk.content_hash).toBe(manifest.content_hash)
    expect(onDisk.expected_counts.checks).toBeGreaterThan(0)
  })

  it('does NOT write a v2 manifest for a v1 run (no Iterates:, no bindings)', async () => {
    seedRunDir(runDir, { planMd: V1_PLAN_MD, objectsToCreate: { standalone_files: [], strategy_objects: [] } })

    const result = await generateCoverageExecutionManifest(runDir, LEGACY)

    expect(result).toBeNull()
    expect(existsSync(join(runDir, 'coverage_execution_manifest.json'))).toBe(false)
  })

  it('throws (never silently falls back to v1) when the plan declares Iterates: but Stage 2 produced no bindings at all', async () => {
    seedRunDir(runDir, { planMd: V2_PLAN_MD, objectsToCreate: { standalone_files: [], strategy_objects: [] } })

    await expect(generateCoverageExecutionManifest(runDir, LEGACY)).rejects.toThrow(/fixture coverage incomplete/)
    expect(existsSync(join(runDir, 'coverage_execution_manifest.json'))).toBe(false)
  })

  it('is idempotent — a second call does not rewrite an existing manifest', async () => {
    seedRunDir(runDir, { planMd: V2_PLAN_MD, objectsToCreate: V2_OBJECTS_TO_CREATE })

    const first = await generateCoverageExecutionManifest(runDir, LEGACY)
    const manifestPath = join(runDir, 'coverage_execution_manifest.json')
    const firstOnDisk = readFileSync(manifestPath, 'utf8')

    const second = await generateCoverageExecutionManifest(runDir, LEGACY)

    expect(second.content_hash).toBe(first.content_hash)
    expect(readFileSync(manifestPath, 'utf8')).toBe(firstOnDisk)
  })

  // Review fix 1/2: the persisted manifest must contain ONLY the frozen,
  // content-hash-sealed fields — no unsealed `carried_results` top-level key —
  // so a downstream re-hash of the on-disk file reproduces the same content_hash,
  // and the fresh-write vs cache-hit return values are the same normalized shape.
  it('persists a manifest whose content_hash round-trips through freezeManifest, with no carried_results key on disk', async () => {
    seedRunDir(runDir, { planMd: V2_PLAN_MD, objectsToCreate: V2_OBJECTS_TO_CREATE })

    await generateCoverageExecutionManifest(runDir, LEGACY)

    const manifestPath = join(runDir, 'coverage_execution_manifest.json')
    const onDisk = JSON.parse(readFileSync(manifestPath, 'utf8'))

    expect(onDisk.carried_results).toBeUndefined()
    const rehashed = freezeManifest(onDisk)
    expect(rehashed.content_hash).toBe(onDisk.content_hash)
  })

  it('does not write a carried_results.json sibling file when there are no carried results', async () => {
    seedRunDir(runDir, { planMd: V2_PLAN_MD, objectsToCreate: V2_OBJECTS_TO_CREATE })

    await generateCoverageExecutionManifest(runDir, LEGACY)

    expect(existsSync(join(runDir, 'carried_results.json'))).toBe(false)
  })

  it('returns the same normalized shape (no carried_results key) whether freshly written or read from the on-disk cache', async () => {
    seedRunDir(runDir, { planMd: V2_PLAN_MD, objectsToCreate: V2_OBJECTS_TO_CREATE })

    const first = await generateCoverageExecutionManifest(runDir, LEGACY)
    const second = await generateCoverageExecutionManifest(runDir, LEGACY)

    expect(first.carried_results).toBeUndefined()
    expect(second.carried_results).toBeUndefined()
    expect(first).toEqual(second)
  })

  it('gates on validateFixtureCoverage: throws when a declared Iterates: value has no binding', async () => {
    const incompleteObjects = {
      standalone_files: [],
      strategy_objects: [
        { name: 'QA-MetricType-Report', covers_iterates: [{ dimension: 'metric-data-type', values: ['Date'] }] },
      ],
      // Only "Date" is bound — "String" is declared in the plan but missing here.
      iteration_fixture_bindings: [
        { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report' },
      ],
    }
    seedRunDir(runDir, { planMd: V2_PLAN_MD, objectsToCreate: incompleteObjects })

    await expect(generateCoverageExecutionManifest(runDir, LEGACY)).rejects.toThrow(/fixture coverage incomplete/)
    expect(existsSync(join(runDir, 'coverage_execution_manifest.json'))).toBe(false)
  })

  // Ship-review P0 fix 1 — atomic write. generateCoverageExecutionManifest must persist
  // via the SAME write-temp-then-rename helper (writeJsonAtomic, lib/json-io.mjs) the
  // rest of the coverage-contract feature (atomicUnitCommit.mjs) already uses, not a
  // plain writeFile — a crash/SIGKILL mid-write must never truncate this content-
  // addressed source-of-truth file. A direct kill-mid-write is impractical to simulate
  // in-process; the practical proxy this test asserts: (a) no stray `*.tmp` temp file
  // is ever left behind in the run dir after a successful generation (the atomic
  // helper's rename-then-cleanup leaves none), and (b) the persisted file round-trips
  // through freezeManifest to the same content_hash it was written with.
  it('persists via the atomic writer — no stray .tmp file left behind, and content_hash round-trips', async () => {
    seedRunDir(runDir, { planMd: V2_PLAN_MD, objectsToCreate: V2_OBJECTS_TO_CREATE })

    const manifest = await generateCoverageExecutionManifest(runDir, LEGACY)

    const entries = readdirSync(runDir)
    expect(entries.some((name) => name.includes('.tmp'))).toBe(false)

    const manifestPath = join(runDir, 'coverage_execution_manifest.json')
    const onDisk = JSON.parse(readFileSync(manifestPath, 'utf8'))
    expect(onDisk.content_hash).toBe(manifest.content_hash)
    expect(freezeManifest(onDisk).content_hash).toBe(onDisk.content_hash)
  })

  // Ship-review P0 fix 2 — stale-manifest detection on resume (ADR 0024 decision 1/12).
  describe('stale-manifest detection on resume', () => {
    it('resuming with UNCHANGED inputs reuses the existing manifest verbatim — no throw, same content_hash (normal resume must not spuriously halt)', async () => {
      seedRunDir(runDir, { planMd: V2_PLAN_MD, objectsToCreate: V2_OBJECTS_TO_CREATE })

      const first = await generateCoverageExecutionManifest(runDir, LEGACY)
      const manifestPath = join(runDir, 'coverage_execution_manifest.json')
      const onDiskBefore = readFileSync(manifestPath, 'utf8')

      // Re-seed with the IDENTICAL plan/objects text — simulates a real resume where
      // nothing about the source inputs changed.
      seedRunDir(runDir, { planMd: V2_PLAN_MD, objectsToCreate: V2_OBJECTS_TO_CREATE })

      let second
      let threw = null
      try {
        second = await generateCoverageExecutionManifest(runDir, LEGACY)
      } catch (err) {
        threw = err
      }

      expect(threw).toBeNull()
      expect(second.content_hash).toBe(first.content_hash)
      expect(readFileSync(manifestPath, 'utf8')).toBe(onDiskBefore)
    })

    it('resuming after the source plan gained a new Iterates: value THROWS an actionable stale-manifest error and does not overwrite the on-disk manifest', async () => {
      seedRunDir(runDir, { planMd: V2_PLAN_MD, objectsToCreate: V2_OBJECTS_TO_CREATE })

      await generateCoverageExecutionManifest(runDir, LEGACY)
      const manifestPath = join(runDir, 'coverage_execution_manifest.json')
      const onDiskBefore = readFileSync(manifestPath, 'utf8')

      // Operator edits the source plan mid-run-dir: a THIRD Iterates: value ("Boolean"),
      // WITH a matching Stage-2 binding — fixture coverage stays complete, so the only
      // thing that should fire is the staleness gate, not the fixture-coverage gate.
      const MUTATED_PLAN_MD = `Metric Data Type QA Plan
- Formatting
    - Metric formatting
        - <P1> Metric data type renders correctly
            - Applies to: Library-Report/authoring; Library-Report/consumption
            - Iterates: metric-data-type = Date; String; Boolean
                - Given a report with a Date metric
                    - Then it renders formatted
`
      const MUTATED_OBJECTS_TO_CREATE = {
        standalone_files: [],
        strategy_objects: [
          { name: 'QA-MetricType-Report', covers_iterates: [{ dimension: 'metric-data-type', values: ['Date', 'String', 'Boolean'] }] },
        ],
        iteration_fixture_bindings: [
          { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Date', fixture_name: 'QA-MetricType-Report' },
          { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'String', fixture_name: 'QA-MetricType-Report' },
          { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Boolean', fixture_name: 'QA-MetricType-Report' },
        ],
      }
      seedRunDir(runDir, { planMd: MUTATED_PLAN_MD, objectsToCreate: MUTATED_OBJECTS_TO_CREATE })

      await expect(generateCoverageExecutionManifest(runDir, LEGACY)).rejects.toThrow(/stale manifest/)

      // Nothing on disk changed — no silent reuse, no silent overwrite.
      expect(readFileSync(manifestPath, 'utf8')).toBe(onDiskBefore)
    })

    // P1 #374 4.2 — the v1 classification used to return null BEFORE the existing
    // manifest was ever read, so a source plan that lost its Iterates: declarations
    // silently downgraded the run to v1 while a frozen v2 manifest (and every artifact
    // derived from it) stayed on disk and in use. That must fail closed.
    it('resuming after the source plan was DOWNGRADED from v2 to v1 throws an actionable rejection instead of silently reverting to v1', async () => {
      seedRunDir(runDir, { planMd: V2_PLAN_MD, objectsToCreate: V2_OBJECTS_TO_CREATE })

      const frozen = await generateCoverageExecutionManifest(runDir, LEGACY)
      expect(frozen.coverage_contract_version).toBe(2)
      const manifestPath = join(runDir, 'coverage_execution_manifest.json')
      const onDiskBefore = readFileSync(manifestPath, 'utf8')

      // The operator strips every Iterates: declaration from the source plan mid-run-dir.
      seedRunDir(runDir, { planMd: V1_PLAN_MD, objectsToCreate: { standalone_files: [], strategy_objects: [] } })

      await expect(generateCoverageExecutionManifest(runDir, LEGACY))
        .rejects.toThrow(/source plan downgraded from v2 to v1 while a frozen v2 manifest exists/)

      // The failure path must not partially write: the frozen manifest is byte-identical.
      expect(readFileSync(manifestPath, 'utf8')).toBe(onDiskBefore)
      expect(readdirSync(runDir).some((name) => name.includes('.tmp'))).toBe(false)
    })

    it('the downgrade rejection names the operator remedy (fresh run dir, or explicit regeneration)', async () => {
      seedRunDir(runDir, { planMd: V2_PLAN_MD, objectsToCreate: V2_OBJECTS_TO_CREATE })
      await generateCoverageExecutionManifest(runDir, LEGACY)
      seedRunDir(runDir, { planMd: V1_PLAN_MD, objectsToCreate: { standalone_files: [], strategy_objects: [] } })

      await expect(generateCoverageExecutionManifest(runDir, LEGACY))
        .rejects.toThrow(/start a fresh run dir or explicitly regenerate the coverage artifacts/)
    })

    // Guard the fix's blast radius: a genuine v1 run must be completely unaffected.
    it('a v1 run with NO existing manifest still returns null — the downgrade guard adds no new failure mode', async () => {
      seedRunDir(runDir, { planMd: V1_PLAN_MD, objectsToCreate: { standalone_files: [], strategy_objects: [] } })

      await expect(generateCoverageExecutionManifest(runDir, LEGACY)).resolves.toBeNull()
      expect(existsSync(join(runDir, 'coverage_execution_manifest.json'))).toBe(false)

      // Idempotent: a second v1 pass is still a clean no-op.
      await expect(generateCoverageExecutionManifest(runDir, LEGACY)).resolves.toBeNull()
    })
  })
})

// Fix A1 (Task 2): the instant a NEW v2 manifest freezes and is written to disk,
// task.scenarios must be seeded with one pending entry per browser execution unit —
// establishing the projection's identity up front instead of leaving it to drift in
// from whatever test_progress.md happens to parse later.
describe('generateCoverageExecutionManifest — freeze-time scenario seeding (fix A1, Task 2)', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'coverage-manifest-seed-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  it('seeds task.scenarios with one pending entry per browser unit on a fresh freeze', async () => {
    seedRunDir(runDir, { planMd: V2_PLAN_MD, objectsToCreate: V2_OBJECTS_TO_CREATE })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(defaultTask('R', '/plan.md', null, {})))

    const manifest = await generateCoverageExecutionManifest(runDir, LEGACY)
    const browserUnitIds = manifest.execution_units.filter((u) => u.kind === 'browser').map((u) => u.id)
    expect(browserUnitIds.length).toBeGreaterThan(0)

    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.scenarios.map((s) => s.id)).toEqual(browserUnitIds)
    expect(task.scenarios.every((s) => s.status === 'pending')).toBe(true)
    // title/priority sourced from the manifest's source_scenarios, never fabricated.
    expect(task.scenarios.every((s) => s.title === 'Metric data type renders correctly')).toBe(true)
    expect(task.scenarios.every((s) => s.priority === 'P1')).toBe(true)
  })

  it('does not write task.json at all when no task.json exists yet (never conjures one into existence)', async () => {
    seedRunDir(runDir, { planMd: V2_PLAN_MD, objectsToCreate: V2_OBJECTS_TO_CREATE })
    await generateCoverageExecutionManifest(runDir, LEGACY)
    expect(existsSync(join(runDir, 'task.json'))).toBe(false)
  })

  it('preserves an already-materialized task.scenarios verbatim (idempotent across resumes)', async () => {
    seedRunDir(runDir, { planMd: V2_PLAN_MD, objectsToCreate: V2_OBJECTS_TO_CREATE })
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(defaultTask('R', '/plan.md', null, {})))

    const first = await generateCoverageExecutionManifest(runDir, LEGACY)
    const afterFirst = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))

    // Simulate real progress: mark the first unit passed.
    afterFirst.scenarios[0].status = 'pass'
    afterFirst.scenarios[0].steps_pass = 4
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(afterFirst))

    // Resume — unchanged inputs, so this hits the cache-hit (`existing`) branch, which
    // must never re-seed or otherwise touch task.json.
    const second = await generateCoverageExecutionManifest(runDir, LEGACY)
    expect(second.content_hash).toBe(first.content_hash)
    const afterSecond = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(afterSecond.scenarios[0].status).toBe('pass')
    expect(afterSecond.scenarios[0].steps_pass).toBe(4)
  })

  it('quarantines a task.scenarios entry whose id the fresh manifest does not own, rather than silently dropping it', async () => {
    seedRunDir(runDir, { planMd: V2_PLAN_MD, objectsToCreate: V2_OBJECTS_TO_CREATE })
    const baseTask = defaultTask('R', '/plan.md', null, {})
    const ghost = { id: 'ghost-unit-from-a-prior-plan-revision', title: 'Stale', priority: 'P3', status: 'pass' }
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ ...baseTask, scenarios: [ghost] }))

    await generateCoverageExecutionManifest(runDir, LEGACY)

    const task = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    expect(task.scenarios.some((s) => s.id === 'ghost-unit-from-a-prior-plan-revision')).toBe(false)

    const quarantinePath = join(runDir, 'quarantined_scenarios.json')
    expect(existsSync(quarantinePath)).toBe(true)
    const quarantined = JSON.parse(readFileSync(quarantinePath, 'utf8'))
    // Quarantine-entry normalization (review follow-up, Task 2): every entry persisted
    // via materializeAndQuarantine carries a `reason` key so the file's shape is never
    // ambiguous — 'not_in_manifest' for a materialization extra like this one.
    expect(quarantined).toEqual([{ ...ghost, reason: 'not_in_manifest' }])
  })
})

describe('isCoverageContractV2', () => {
  it('is true whenever the source plan declares at least one Iterates: member', () => {
    const withIterates = { scenarios: [{ id: 's1', iterates: [{ dimension: 'd', values: ['v'] }] }] }
    expect(isCoverageContractV2(withIterates)).toBe(true)
  })

  it('is false when no scenario declares Iterates: — independent of Stage-2 bindings', () => {
    const withoutIterates = { scenarios: [{ id: 's1', iterates: [] }] }
    expect(isCoverageContractV2(withoutIterates)).toBe(false)
  })

  it('is false for a plan with no scenarios at all', () => {
    expect(isCoverageContractV2({ scenarios: [] })).toBe(false)
  })
})
