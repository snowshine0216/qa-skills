import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  isCoverageContractV2,
  generateCoverageExecutionManifest,
} from '../../lib/runStage.mjs'
import { freezeManifest } from '../../lib/coverage-contract/manifestFreeze.mjs'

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

    const manifest = await generateCoverageExecutionManifest(runDir)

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

    const result = await generateCoverageExecutionManifest(runDir)

    expect(result).toBeNull()
    expect(existsSync(join(runDir, 'coverage_execution_manifest.json'))).toBe(false)
  })

  it('throws (never silently falls back to v1) when the plan declares Iterates: but Stage 2 produced no bindings at all', async () => {
    seedRunDir(runDir, { planMd: V2_PLAN_MD, objectsToCreate: { standalone_files: [], strategy_objects: [] } })

    await expect(generateCoverageExecutionManifest(runDir)).rejects.toThrow(/fixture coverage incomplete/)
    expect(existsSync(join(runDir, 'coverage_execution_manifest.json'))).toBe(false)
  })

  it('is idempotent — a second call does not rewrite an existing manifest', async () => {
    seedRunDir(runDir, { planMd: V2_PLAN_MD, objectsToCreate: V2_OBJECTS_TO_CREATE })

    const first = await generateCoverageExecutionManifest(runDir)
    const manifestPath = join(runDir, 'coverage_execution_manifest.json')
    const firstOnDisk = readFileSync(manifestPath, 'utf8')

    const second = await generateCoverageExecutionManifest(runDir)

    expect(second.content_hash).toBe(first.content_hash)
    expect(readFileSync(manifestPath, 'utf8')).toBe(firstOnDisk)
  })

  // Review fix 1/2: the persisted manifest must contain ONLY the frozen,
  // content-hash-sealed fields — no unsealed `carried_results` top-level key —
  // so a downstream re-hash of the on-disk file reproduces the same content_hash,
  // and the fresh-write vs cache-hit return values are the same normalized shape.
  it('persists a manifest whose content_hash round-trips through freezeManifest, with no carried_results key on disk', async () => {
    seedRunDir(runDir, { planMd: V2_PLAN_MD, objectsToCreate: V2_OBJECTS_TO_CREATE })

    await generateCoverageExecutionManifest(runDir)

    const manifestPath = join(runDir, 'coverage_execution_manifest.json')
    const onDisk = JSON.parse(readFileSync(manifestPath, 'utf8'))

    expect(onDisk.carried_results).toBeUndefined()
    const rehashed = freezeManifest(onDisk)
    expect(rehashed.content_hash).toBe(onDisk.content_hash)
  })

  it('does not write a carried_results.json sibling file when there are no carried results', async () => {
    seedRunDir(runDir, { planMd: V2_PLAN_MD, objectsToCreate: V2_OBJECTS_TO_CREATE })

    await generateCoverageExecutionManifest(runDir)

    expect(existsSync(join(runDir, 'carried_results.json'))).toBe(false)
  })

  it('returns the same normalized shape (no carried_results key) whether freshly written or read from the on-disk cache', async () => {
    seedRunDir(runDir, { planMd: V2_PLAN_MD, objectsToCreate: V2_OBJECTS_TO_CREATE })

    const first = await generateCoverageExecutionManifest(runDir)
    const second = await generateCoverageExecutionManifest(runDir)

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

    await expect(generateCoverageExecutionManifest(runDir)).rejects.toThrow(/fixture coverage incomplete/)
    expect(existsSync(join(runDir, 'coverage_execution_manifest.json'))).toBe(false)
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
