// Task 6 (fix A3, part 1) — manifest schema versioning + genuine legacy freeze path.
//
// The NEXT task changes v2 check generation (tagged union + acceptance checks).
// `assertResumeRederivationMatches` (coverage-contract/manifestResumeGuards.mjs) re-derives the manifest with whatever
// builder is CURRENT and compares content_hash — so any schema change would
// hard-fail resume of every existing frozen manifest (e.g. a real run dir frozen
// under today's shape) unless resume picks the builder that matches what is
// already on disk. This suite pins that seam: `resolveManifestSchemaVersion`
// classifies an on-disk manifest as v1 (no `manifest_schema_version` field —
// every manifest ever frozen before this task) or v2 (the field is present);
// `buildManifestLegacy` reproduces TODAY's exact output (frozen fixture, byte-
// and hash-stable) so a v1 manifest can always be re-derived and never spuriously
// reported stale, even after `buildManifest` moves on.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import { buildManifest, buildManifestLegacy } from '../../lib/coverage-contract/manifestBuilder.mjs'
import { resolveManifestSchemaVersion } from '../../lib/coverage-contract/manifestSchemaVersion.mjs'
import { freezeManifest } from '../../lib/coverage-contract/manifestFreeze.mjs'
import { generateCoverageExecutionManifest } from '../../lib/coverage-contract/manifestGeneration.mjs'
import { parseQaPlan } from '../../lib/test-plan/parseQaPlan.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const FIXTURE_DIR = join(SCRIPT_DIR, '..', 'fixtures', 'coverage-contract-v2')

const PLAN_MD = readFileSync(join(FIXTURE_DIR, 'inline_qa_plan.md'), 'utf8')
const OBJECTS_TO_CREATE = JSON.parse(readFileSync(join(FIXTURE_DIR, 'objects_to_create.json'), 'utf8'))
const FROZEN_LEGACY_FIXTURE = JSON.parse(readFileSync(join(FIXTURE_DIR, 'frozen_manifest_legacy.json'), 'utf8'))
const ENV_BUILD_IDENTITY = { env: 'frozen-fixture', build: '11.6.0700' }

function buildArgs() {
  return {
    parsedPlan: parseQaPlan(PLAN_MD),
    objectsToCreate: OBJECTS_TO_CREATE,
    envBuildIdentity: ENV_BUILD_IDENTITY,
    policy: {},
    contractVersion: 2,
  }
}

describe('resolveManifestSchemaVersion', () => {
  it('classifies a manifest with no manifest_schema_version field as v1 (legacy default)', () => {
    expect(resolveManifestSchemaVersion({ coverage_contract_version: 2 })).toBe(1)
  })

  it('classifies a manifest with manifest_schema_version: 2 as v2', () => {
    expect(resolveManifestSchemaVersion({ coverage_contract_version: 2, manifest_schema_version: 2 })).toBe(2)
  })

  it('reads manifest_schema_version literally when present, even a value other than 1/2', () => {
    expect(resolveManifestSchemaVersion({ manifest_schema_version: 7 })).toBe(7)
  })
})

describe('buildManifest — new manifests carry manifest_schema_version', () => {
  it('stamps manifest_schema_version: 2 on every newly built manifest', () => {
    const manifest = buildManifest(buildArgs())
    expect(manifest.manifest_schema_version).toBe(2)
    expect(resolveManifestSchemaVersion(manifest)).toBe(2)
  })
})

describe('buildManifestLegacy — pinned against the frozen pre-Task-6 fixture', () => {
  it('carries NO manifest_schema_version field (today\'s untagged shape, unversioned)', () => {
    const manifest = buildManifestLegacy(buildArgs())
    expect(manifest.manifest_schema_version).toBeUndefined()
    expect(resolveManifestSchemaVersion(manifest)).toBe(1)
  })

  it('deep-equals the committed frozen_manifest_legacy.json fixture once frozen', () => {
    const frozen = freezeManifest(buildManifestLegacy(buildArgs()))
    expect(frozen).toEqual(FROZEN_LEGACY_FIXTURE)
  })

  it('reproduces the fixture\'s exact content_hash (hash-stable pin against future drift)', () => {
    const frozen = freezeManifest(buildManifestLegacy(buildArgs()))
    expect(frozen.content_hash).toBe(FROZEN_LEGACY_FIXTURE.content_hash)
    expect(frozen.content_hash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('is a pure function — repeated calls deep-equal each other', () => {
    const first = buildManifestLegacy(buildArgs())
    const second = buildManifestLegacy(buildArgs())
    expect(first).toEqual(second)
  })
})

// Integration: generateCoverageExecutionManifest resumes each schema generation
// through the builder that matches what is ALREADY on disk, not unconditionally
// through the current builder.
describe('generateCoverageExecutionManifest — resume picks the builder by on-disk schema version', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'manifest-schema-compat-')) })
  afterEach(() => { rmSync(runDir, { recursive: true, force: true }) })

  function seedRunDir() {
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), PLAN_MD)
    writeFileSync(join(runDir, 'context', 'environment.json'), JSON.stringify(ENV_BUILD_IDENTITY))
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify(OBJECTS_TO_CREATE))
  }

  it('a v1 (versionless) on-disk manifest resumes with ZERO staleness errors, byte-identical, via buildManifestLegacy', async () => {
    seedRunDir()
    const manifestPath = join(runDir, 'coverage_execution_manifest.json')
    // Simulates a REAL run dir frozen before this task existed — no
    // manifest_schema_version field at all, today's exact untagged shape.
    writeFileSync(manifestPath, JSON.stringify(FROZEN_LEGACY_FIXTURE))
    const onDiskBefore = readFileSync(manifestPath, 'utf8')

    expect(resolveManifestSchemaVersion(FROZEN_LEGACY_FIXTURE)).toBe(1)

    const result = await generateCoverageExecutionManifest(runDir, { QA_CLARIFICATION_LEGACY: '1' })

    expect(result.content_hash).toBe(FROZEN_LEGACY_FIXTURE.content_hash)
    expect(result.manifest_schema_version).toBeUndefined()
    // Frozen bytes on disk are never rewritten on a clean resume.
    expect(readFileSync(manifestPath, 'utf8')).toBe(onDiskBefore)
  })

  it('a version-2 on-disk manifest resumes with ZERO staleness errors via buildManifest (the current builder)', async () => {
    seedRunDir()
    const manifestPath = join(runDir, 'coverage_execution_manifest.json')

    const first = await generateCoverageExecutionManifest(runDir, { QA_CLARIFICATION_LEGACY: '1' })
    expect(resolveManifestSchemaVersion(first)).toBe(2)
    const onDiskBefore = readFileSync(manifestPath, 'utf8')

    // Re-seed with IDENTICAL inputs — a normal resume, nothing changed.
    seedRunDir()
    const second = await generateCoverageExecutionManifest(runDir, { QA_CLARIFICATION_LEGACY: '1' })

    expect(second.content_hash).toBe(first.content_hash)
    expect(readFileSync(manifestPath, 'utf8')).toBe(onDiskBefore)
  })

  it('a v1 manifest whose inputs genuinely changed still throws the actionable stale-manifest error (the legacy path is not a staleness bypass)', async () => {
    seedRunDir()
    const manifestPath = join(runDir, 'coverage_execution_manifest.json')
    writeFileSync(manifestPath, JSON.stringify(FROZEN_LEGACY_FIXTURE))

    // Mutate the source plan's Iterates: declarations under the frozen legacy manifest.
    const MUTATED_PLAN_MD = PLAN_MD.replace(
      'Iterates: metric-data-type = Date; String; Char; Date',
      'Iterates: metric-data-type = Date; String; Char; Boolean',
    )
    writeFileSync(join(runDir, 'context', 'qa_plan_input.md'), MUTATED_PLAN_MD)
    writeFileSync(join(runDir, 'objects_to_create.json'), JSON.stringify({
      ...OBJECTS_TO_CREATE,
      strategy_objects: OBJECTS_TO_CREATE.strategy_objects.map((obj) => obj.name !== 'QA-MetricType-Report' ? obj : {
        ...obj,
        covers_iterates: [{ dimension: 'metric-data-type', values: ['Date', 'String', 'Char', 'Boolean'] }],
      }),
      iteration_fixture_bindings: [
        ...OBJECTS_TO_CREATE.iteration_fixture_bindings,
        { source_scenario_id: 'scenario-01', dimension: 'metric-data-type', value: 'Boolean', fixture_name: 'QA-MetricType-Report' },
      ],
    }))

    await expect(generateCoverageExecutionManifest(runDir, { QA_CLARIFICATION_LEGACY: '1' })).rejects.toThrow(/stale manifest/)
    expect(existsSync(manifestPath)).toBe(true)
    expect(JSON.parse(readFileSync(manifestPath, 'utf8'))).toEqual(FROZEN_LEGACY_FIXTURE)
  })
})
