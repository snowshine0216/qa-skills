// Fix A1: pure manifest <-> projection identity reconciliation. `diagnoseProjection`
// compares a task.json projection's scenarios[] entries against the frozen manifest's
// browser execution units (kind === 'browser' only — unsupported units are never
// expected in the projection); `materializeProjection` rebuilds a manifest-ordered
// projection from that diagnosis. Both are pure: no I/O, no mutation of inputs.
import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import { parseQaPlan } from '../../lib/test-plan/parseQaPlan.mjs'
import { buildManifest } from '../../lib/coverage-contract/manifestBuilder.mjs'
import { freezeManifest } from '../../lib/coverage-contract/manifestFreeze.mjs'
import { synthesizeBindings } from '../support/coverageContractPins.mjs'
import {
  diagnoseProjection, materializeProjection, assertUnitInManifest,
  UNIT_NOT_IN_MANIFEST, manifestBrowserUnits, isV3Manifest,
} from '../../lib/coverage-contract/manifestReconcile.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const FIXTURE_ROOT = join(SCRIPT_DIR, '..', 'fixtures', 'coverage-contract-real-plans')

// A small hand-built manifest: 5 browser units + 1 unsupported unit, across two
// source scenarios. Kept minimal and literal (not routed through buildManifest) so
// the unit tests exercise diagnoseProjection/materializeProjection in isolation.
function buildTestManifest() {
  return {
    coverage_contract_version: 2,
    source_scenarios: [
      { id: 'scenario-01', title: 'Metric formatting', priority: 'P1' },
      { id: 'scenario-02', title: 'Dashboard filters', priority: 'P2' },
    ],
    execution_units: [
      { id: 'unit-1', source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
      { id: 'unit-2', source_scenario_id: 'scenario-01', surface: 'Library-Report', mode: 'consumption', kind: 'browser', coverage_depth: 'secondary' },
      { id: 'unit-3', source_scenario_id: 'scenario-01', surface: 'Mobile', mode: 'authoring', kind: 'unsupported', coverage_depth: null },
      { id: 'unit-4', source_scenario_id: 'scenario-02', surface: 'Library-Dashboard', mode: 'authoring', kind: 'browser', coverage_depth: 'master' },
      { id: 'unit-5', source_scenario_id: 'scenario-02', surface: 'Library-Dashboard', mode: 'consumption', kind: 'browser', coverage_depth: 'secondary' },
      { id: 'unit-6', source_scenario_id: 'scenario-02', surface: 'Webstation', mode: 'authoring', kind: 'browser', coverage_depth: 'secondary' },
    ],
    checks: [],
    fixture_groups: [],
    dependencies: [],
    expected_counts: {},
    warnings: [],
    env_build_identity: null,
    content_hash: 'test-hash',
  }
}

// The 5 browser units in manifest order, each carrying a realistic completed
// projection entry (status + steps_pass), used as the "complete projection" base.
function completeProjection() {
  return [
    { id: 'unit-1', title: 'Metric formatting', priority: 'P1', status: 'pass', steps_pass: 4 },
    { id: 'unit-2', title: 'Metric formatting', priority: 'P1', status: 'pass', steps_pass: 3 },
    { id: 'unit-4', title: 'Dashboard filters', priority: 'P2', status: 'fail', steps_pass: 1 },
    { id: 'unit-5', title: 'Dashboard filters', priority: 'P2', status: 'pass', steps_pass: 2 },
    { id: 'unit-6', title: 'Dashboard filters', priority: 'P2', status: 'skipped', steps_pass: 0 },
  ]
}

const V3_MANIFEST = {
  coverage_contract_version: 3,
  execution_units: [
    { unit_id: 'campaign_00000001:master', campaign_id: 'campaign_00000001', role: 'master' },
  ],
}

const V3_PROJECTION = [{
  id: 'campaign_00000001:master',
  title: 'CMP-1:master',
  priority: 'P0',
  status: 'pending',
  v3: { campaign_id: 'campaign_00000001', role: 'master' },
}]

describe('diagnoseProjection', () => {
  it('is ok with empty missing/extra/duplicates when the projection exactly covers the browser units', () => {
    const result = diagnoseProjection({ manifest: buildTestManifest(), scenarios: completeProjection() })
    expect(result).toEqual({ ok: true, missing: [], extra: [], duplicates: [] })
  })

  it('never expects the unsupported unit in the projection', () => {
    // completeProjection() has 5 entries (no unit-3, the unsupported unit) and is
    // still fully ok — proves unsupported units are excluded from the comparison.
    const manifest = buildTestManifest()
    expect(manifest.execution_units.some((u) => u.id === 'unit-3' && u.kind === 'unsupported')).toBe(true)
    const result = diagnoseProjection({ manifest, scenarios: completeProjection() })
    expect(result.ok).toBe(true)
  })

  it('reports missing browser-unit IDs in manifest order when projection entries are absent', () => {
    const projection = completeProjection().filter((s) => s.id !== 'unit-2' && s.id !== 'unit-6')
    const result = diagnoseProjection({ manifest: buildTestManifest(), scenarios: projection })
    expect(result.ok).toBe(false)
    expect(result.missing).toEqual(['unit-2', 'unit-6'])
    expect(result.extra).toEqual([])
    expect(result.duplicates).toEqual([])
  })

  it('reports an unknown extra ID in projection order', () => {
    const projection = [
      { id: 'unit-99', title: 'Ghost scenario', priority: 'P3', status: 'pass' },
      ...completeProjection(),
    ]
    const result = diagnoseProjection({ manifest: buildTestManifest(), scenarios: projection })
    expect(result.ok).toBe(false)
    expect(result.extra).toEqual(['unit-99'])
    expect(result.missing).toEqual([])
    expect(result.duplicates).toEqual([])
  })

  it('reports a duplicated ID once, in manifest order', () => {
    const base = completeProjection()
    const projection = [...base, { id: 'unit-4', title: 'Dashboard filters', priority: 'P2', status: 'pass', steps_pass: 2 }]
    const result = diagnoseProjection({ manifest: buildTestManifest(), scenarios: projection })
    expect(result.ok).toBe(false)
    expect(result.duplicates).toEqual(['unit-4'])
    expect(result.missing).toEqual([])
    expect(result.extra).toEqual([])
  })

  it('does not mutate the manifest or scenarios inputs', () => {
    const manifest = buildTestManifest()
    const scenarios = completeProjection().filter((s) => s.id !== 'unit-2')
    const manifestCopy = JSON.parse(JSON.stringify(manifest))
    const scenariosCopy = JSON.parse(JSON.stringify(scenarios))
    diagnoseProjection({ manifest, scenarios })
    expect(manifest).toEqual(manifestCopy)
    expect(scenarios).toEqual(scenariosCopy)
  })
})

describe('materializeProjection', () => {
  it('returns a manifest-ordered projection, one entry per browser unit, when the projection is already complete', () => {
    const result = materializeProjection({ manifest: buildTestManifest(), scenarios: completeProjection() })
    expect(result.scenarios.map((s) => s.id)).toEqual(['unit-1', 'unit-2', 'unit-4', 'unit-5', 'unit-6'])
    expect(result.scenarios).toEqual(completeProjection())
    expect(result.quarantined).toEqual([])
  })

  it('preserves existing entries (status/steps_pass intact) and seeds missing entries as pending with the source scenario title/priority', () => {
    const projection = completeProjection().filter((s) => s.id !== 'unit-2' && s.id !== 'unit-6')
    const result = materializeProjection({ manifest: buildTestManifest(), scenarios: projection })

    expect(result.scenarios.map((s) => s.id)).toEqual(['unit-1', 'unit-2', 'unit-4', 'unit-5', 'unit-6'])

    const unit1 = result.scenarios.find((s) => s.id === 'unit-1')
    expect(unit1).toEqual({ id: 'unit-1', title: 'Metric formatting', priority: 'P1', status: 'pass', steps_pass: 4 })

    const unit2 = result.scenarios.find((s) => s.id === 'unit-2')
    expect(unit2).toEqual({ id: 'unit-2', title: 'Metric formatting', priority: 'P1', status: 'pending' })

    const unit6 = result.scenarios.find((s) => s.id === 'unit-6')
    expect(unit6).toEqual({ id: 'unit-6', title: 'Dashboard filters', priority: 'P2', status: 'pending' })

    expect(result.quarantined).toEqual([])
  })

  it('collapses a duplicated ID to its first occurrence and quarantines the later one', () => {
    const base = completeProjection()
    const laterDuplicate = { id: 'unit-4', title: 'Dashboard filters', priority: 'P2', status: 'pass', steps_pass: 99 }
    const projection = [...base, laterDuplicate]
    const result = materializeProjection({ manifest: buildTestManifest(), scenarios: projection })

    const unit4 = result.scenarios.find((s) => s.id === 'unit-4')
    expect(unit4).toEqual(base.find((s) => s.id === 'unit-4'))
    expect(result.scenarios.filter((s) => s.id === 'unit-4')).toHaveLength(1)
    expect(result.quarantined).toEqual([laterDuplicate])
  })

  it('moves an extra entry (unknown ID) to quarantined verbatim', () => {
    const ghost = { id: 'unit-99', title: 'Ghost scenario', priority: 'P3', status: 'pass' }
    const projection = [ghost, ...completeProjection()]
    const result = materializeProjection({ manifest: buildTestManifest(), scenarios: projection })

    expect(result.scenarios.map((s) => s.id)).toEqual(['unit-1', 'unit-2', 'unit-4', 'unit-5', 'unit-6'])
    expect(result.quarantined).toEqual([ghost])
  })

  it('does not mutate its inputs', () => {
    const manifest = buildTestManifest()
    const scenarios = completeProjection().filter((s) => s.id !== 'unit-5')
    const manifestCopy = JSON.parse(JSON.stringify(manifest))
    const scenariosCopy = JSON.parse(JSON.stringify(scenarios))
    materializeProjection({ manifest, scenarios })
    expect(manifest).toEqual(manifestCopy)
    expect(scenarios).toEqual(scenariosCopy)
  })

  // Final-review finding 4: both entry points group by `entry.id` unguarded, so a
  // null/undefined hole in a hand-edited or truncated task.json projection raised a
  // raw TypeError out of a module whose entire contract is "never throws, degrade
  // gracefully" (the reconcile recovery path is best-effort by design). A holed entry
  // carries no id to reconcile against, so it is dropped, not quarantined.
  it('drops a null/undefined projection entry instead of raising a TypeError', () => {
    const projection = [null, ...completeProjection(), undefined]
    const result = materializeProjection({ manifest: buildTestManifest(), scenarios: projection })
    expect(result.scenarios).toEqual(completeProjection())
    expect(result.quarantined).toEqual([])
  })

  it('diagnoses a projection containing a null entry without throwing', () => {
    const diagnosis = diagnoseProjection({ manifest: buildTestManifest(), scenarios: [null, ...completeProjection()] })
    expect(diagnosis.ok).toBe(true)
  })
})

describe('coverage-contract v3 boundary', () => {
  it('recognizes only the explicit v3 contract marker', () => {
    expect(isV3Manifest(V3_MANIFEST)).toBe(true)
    expect(isV3Manifest(buildTestManifest())).toBe(false)
    expect(isV3Manifest({ execution_units: V3_MANIFEST.execution_units })).toBe(false)
  })

  it('does not diagnose a campaign-keyed v3 projection with v2 identity rules', () => {
    expect(diagnoseProjection({ manifest: V3_MANIFEST, scenarios: V3_PROJECTION }))
      .toEqual({ ok: true, missing: [], extra: [], duplicates: [] })
  })

  it('passes a v3 projection through without dropping its campaign identity metadata', () => {
    const result = materializeProjection({ manifest: V3_MANIFEST, scenarios: V3_PROJECTION })
    expect(result).toEqual({ scenarios: V3_PROJECTION, quarantined: [] })
  })

  it('leaves v3 unit validation to the v3 manifest-integrity boundary', () => {
    expect(() => assertUnitInManifest({
      manifest: V3_MANIFEST,
      unitId: 'campaign_00000001:master',
    })).not.toThrow()
  })
})

// Duplication fix (review follow-up, Task 2): `manifestBrowserUnits` was a private
// helper re-derived inline at reconciler.mjs's orphan-result quarantine site
// (`(manifest.execution_units || []).filter((u) => u.kind === 'browser')`). Exported
// here so reconciler.mjs can use the single source of truth instead.
describe('manifestBrowserUnits', () => {
  it('returns only kind === "browser" units, in manifest order', () => {
    const units = manifestBrowserUnits(buildTestManifest())
    expect(units.map((u) => u.id)).toEqual(['unit-1', 'unit-2', 'unit-4', 'unit-5', 'unit-6'])
  })

  it('returns an empty array for a manifest with no execution_units', () => {
    expect(manifestBrowserUnits({})).toEqual([])
    expect(manifestBrowserUnits(null)).toEqual([])
  })
})

// Skipped-unit seeding fidelity (review follow-up, Task 2): a v2 unit missing from the
// projection may have a KNOWN status from the raw pre-partition parsed test_progress.md
// (e.g. 'skipped') that must survive materialization instead of being blindly relabeled
// 'pending'. `knownStatuses` is consulted ONLY when seeding a missing entry — never
// overrides an entry that is already present in the projection.
describe('materializeProjection — knownStatuses (review follow-up, Task 2)', () => {
  it('seeds a missing unit with its known status instead of "pending" when knownStatuses has an entry for it', () => {
    const projection = completeProjection().filter((s) => s.id !== 'unit-2' && s.id !== 'unit-6')
    const knownStatuses = new Map([['unit-2', 'skipped'], ['unit-6', 'skipped']])
    const result = materializeProjection({ manifest: buildTestManifest(), scenarios: projection, knownStatuses })

    const unit2 = result.scenarios.find((s) => s.id === 'unit-2')
    expect(unit2).toEqual({ id: 'unit-2', title: 'Metric formatting', priority: 'P1', status: 'skipped' })
    const unit6 = result.scenarios.find((s) => s.id === 'unit-6')
    expect(unit6).toEqual({ id: 'unit-6', title: 'Dashboard filters', priority: 'P2', status: 'skipped' })
  })

  it('falls back to "pending" for a missing unit with no entry in knownStatuses', () => {
    const projection = completeProjection().filter((s) => s.id !== 'unit-2')
    const knownStatuses = new Map([['unit-6', 'skipped']])
    const result = materializeProjection({ manifest: buildTestManifest(), scenarios: projection, knownStatuses })
    const unit2 = result.scenarios.find((s) => s.id === 'unit-2')
    expect(unit2.status).toBe('pending')
  })

  it('defaults to "pending" (byte-identical to before) when knownStatuses is omitted entirely', () => {
    const projection = completeProjection().filter((s) => s.id !== 'unit-2')
    const result = materializeProjection({ manifest: buildTestManifest(), scenarios: projection })
    expect(result.scenarios.find((s) => s.id === 'unit-2').status).toBe('pending')
  })

  it('never overrides an entry already present in the projection, even if knownStatuses disagrees', () => {
    const projection = completeProjection() // unit-1 present with status 'pass'
    const knownStatuses = new Map([['unit-1', 'skipped']])
    const result = materializeProjection({ manifest: buildTestManifest(), scenarios: projection, knownStatuses })
    expect(result.scenarios.find((s) => s.id === 'unit-1').status).toBe('pass')
  })
})

describe('assertUnitInManifest — fix A1 mutating-path rejection (Task 2)', () => {
  it('does not throw for a known browser-unit id', () => {
    expect(() => assertUnitInManifest({ manifest: buildTestManifest(), unitId: 'unit-1' })).not.toThrow()
  })

  it('throws a typed UNIT_NOT_IN_MANIFEST error for an id absent from the manifest entirely', () => {
    let caught = null
    try {
      assertUnitInManifest({ manifest: buildTestManifest(), unitId: 'unit-99' })
    } catch (err) {
      caught = err
    }
    expect(caught).not.toBeNull()
    expect(caught.code).toBe('UNIT_NOT_IN_MANIFEST')
    expect(caught.message).toContain('unit-99')
  })

  it('exports the UNIT_NOT_IN_MANIFEST code as a stable constant matching the thrown error code', () => {
    expect(UNIT_NOT_IN_MANIFEST).toBe('UNIT_NOT_IN_MANIFEST')
  })

  it('throws for a non-browser (unsupported) unit id — only browser units count as manifest identity', () => {
    let caught = null
    try {
      assertUnitInManifest({ manifest: buildTestManifest(), unitId: 'unit-3' })
    } catch (err) {
      caught = err
    }
    expect(caught?.code).toBe('UNIT_NOT_IN_MANIFEST')
  })

  it('does not mutate the manifest input', () => {
    const manifest = buildTestManifest()
    const manifestCopy = JSON.parse(JSON.stringify(manifest))
    try { assertUnitInManifest({ manifest, unitId: 'unit-99' }) } catch { /* expected */ }
    expect(manifest).toEqual(manifestCopy)
  })
})

// Real-data regression (contract-mandated): BCIN-8337's SHA-pinned fixture yields
// exactly 244 browser units (provenance.json pins browserUnits: 244). Reproduces the
// 244-vs-190 drift by dropping the LAST 54 browser units (manifest order) from the
// projection, then proves both functions reconcile it exactly.
describe('real-plan regression — BCIN-8337 244-vs-190 drift', () => {
  function loadBcin8337Manifest() {
    const dir = join(FIXTURE_ROOT, 'BCIN-8337')
    const provenancePath = join(dir, 'provenance.json')
    if (!existsSync(provenancePath)) {
      throw new Error(`Missing committed fixture provenance for BCIN-8337 at ${provenancePath}`)
    }
    const provenance = JSON.parse(readFileSync(provenancePath, 'utf8'))
    const planPath = join(dir, provenance.fixture_file)
    const planText = readFileSync(planPath, 'utf8')
    const parsedPlan = parseQaPlan(planText)
    return freezeManifest(buildManifest({
      parsedPlan,
      objectsToCreate: synthesizeBindings(parsedPlan),
      envBuildIdentity: { env: 'manifest-reconcile-test', build: 'n/a' },
      policy: {},
      contractVersion: 2,
    }))
  }

  function buildStaleProjection(browserUnits, manifest) {
    const scenarioLookup = new Map(manifest.source_scenarios.map((s) => [s.id, s]))
    return browserUnits.map((unit) => {
      const source = scenarioLookup.get(unit.source_scenario_id)
      return { id: unit.id, title: source.title, priority: source.priority, status: 'pass' }
    })
  }

  it('the fixture yields exactly 244 browser units', () => {
    const manifest = loadBcin8337Manifest()
    const browserUnits = manifest.execution_units.filter((u) => u.kind === 'browser')
    expect(browserUnits.length).toBe(244)
  })

  it('diagnoseProjection reports exactly the dropped 54 IDs, in manifest order, from a stale 190-entry projection', () => {
    const manifest = loadBcin8337Manifest()
    const browserUnits = manifest.execution_units.filter((u) => u.kind === 'browser')
    const retained = browserUnits.slice(0, 190)
    const dropped = browserUnits.slice(190)
    expect(retained.length).toBe(190)
    expect(dropped.length).toBe(54)

    const staleProjection = buildStaleProjection(retained, manifest)
    const result = diagnoseProjection({ manifest, scenarios: staleProjection })

    expect(result.ok).toBe(false)
    expect(result.missing).toEqual(dropped.map((u) => u.id))
    expect(result.extra).toEqual([])
    expect(result.duplicates).toEqual([])
  })

  it('materializeProjection restores all 244 browser units, with the 54 dropped ones seeded as pending', () => {
    const manifest = loadBcin8337Manifest()
    const browserUnits = manifest.execution_units.filter((u) => u.kind === 'browser')
    const retained = browserUnits.slice(0, 190)
    const dropped = browserUnits.slice(190)

    const staleProjection = buildStaleProjection(retained, manifest)
    const result = materializeProjection({ manifest, scenarios: staleProjection })

    expect(result.scenarios).toHaveLength(244)
    expect(result.scenarios.map((s) => s.id)).toEqual(browserUnits.map((u) => u.id))
    expect(result.quarantined).toEqual([])

    const seeded = result.scenarios.filter((s) => dropped.some((u) => u.id === s.id))
    expect(seeded).toHaveLength(54)
    expect(seeded.every((s) => s.status === 'pending')).toBe(true)

    const scenarioLookup = new Map(manifest.source_scenarios.map((s) => [s.id, s]))
    for (const unit of dropped) {
      const source = scenarioLookup.get(unit.source_scenario_id)
      const entry = result.scenarios.find((s) => s.id === unit.id)
      expect(entry).toEqual({ id: unit.id, title: source.title, priority: source.priority, status: 'pending' })
    }

    const preserved = result.scenarios.filter((s) => retained.some((u) => u.id === s.id))
    expect(preserved).toHaveLength(190)
    expect(preserved.every((s) => s.status === 'pass')).toBe(true)
  })
})
