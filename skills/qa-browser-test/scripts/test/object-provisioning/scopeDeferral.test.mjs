// S3.2: scope-deferred clone provisioning. Pure stamps over the bcin9446
// shared fixture after exclusive clones are applied.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { applyExclusiveClones } from '../../lib/object-provisioning/exclusiveCloneApply.mjs'
import { buildTestObjectManifest } from '../../lib/object-provisioning/testObjectManifest.mjs'
import { scenarioIdsForExpression } from '../../lib/scenario-execution/scopeScenarioIds.mjs'
import {
  applyScopeToManifest,
  deferOutOfScopeEntries,
  deferredCloneAliases,
  undeferEntries,
} from '../../lib/object-provisioning/scopeDeferral.mjs'

const FIXTURE_DIR = new URL('../fixtures/bcin9446-shared-fixture/', import.meta.url)
const readFixture = (name) => JSON.parse(readFileSync(new URL(name, FIXTURE_DIR), 'utf8'))
const DEFERRED_AT = '2026-09-16T17:00:00.000Z'
const UNDEFERRED_AT = '2026-09-16T18:00:00.000Z'

// Recorded from bcin9446-shared-fixture after applyExclusiveClones: 33 clones,
// 4 owned by scenarios 01/06/07/08 (inside 01-33), 29 owned outside 01-33
// (18 of those by 34-53; 11 by later mutating scenarios 60+).
const SELECTED_CLONE_ALIASES = Object.freeze([
  'RPT_FlatGrid__x08',
  'RPT_NormalObjectPrompt__x01',
  'RPT_NormalObjectPrompt__x06',
  'RPT_NormalObjectPrompt__x07',
])
const DEFERRED_CLONE_ALIASES = Object.freeze([
  'RPT_FlatGrid__x70',
  'RPT_NormalObjectPrompt__x36',
  'RPT_NormalObjectPrompt__x37',
  'RPT_NormalObjectPrompt__x38',
  'RPT_NormalObjectPrompt__x40',
  'RPT_NormalObjectPrompt__x41',
  'RPT_NormalObjectPrompt__x42',
  'RPT_NormalObjectPrompt__x43',
  'RPT_NormalObjectPrompt__x45',
  'RPT_NormalObjectPrompt__x46',
  'RPT_NormalObjectPrompt__x47',
  'RPT_NormalObjectPrompt__x48',
  'RPT_NormalObjectPrompt__x49',
  'RPT_NormalObjectPrompt__x60',
  'RPT_NormalObjectPrompt__x61',
  'RPT_NormalObjectPrompt__x62',
  'RPT_NormalObjectPrompt__x68',
  'RPT_NormalObjectPrompt__x72',
  'RPT_NormalObjectPrompt__x76',
  'RPT_NormalObjectPrompt__x81',
  'RPT_NotInUserLibrary__x39',
  'RPT_SqlView__x50',
  'RPT_SqlView__x51',
  'RPT_SqlView__x52',
  'RPT_Static__x35',
  'RPT_TemplatePrompt__x34',
  'RPT_TemplatePrompt__x64',
  'RPT_TemplatePrompt__x67',
  'RPT_TemplatePrompt__x80',
])
const UNDEFERRED_ALIASES = Object.freeze([
  'RPT_NormalObjectPrompt__x36',
  'RPT_NormalObjectPrompt__x37',
])

const consumptionExpression = (count) => Array.from({ length: count }, (_, index) => {
  const digits = String(index + 1).padStart(2, '0')
  return `scenario-${digits}--Library-Report--consumption`
}).join(',')

function appliedFixture() {
  const aggregate = readFixture('objects_aggregate.json')
  const scenarios = readFixture('scenarios.json')
  return {
    aggregate: applyExclusiveClones({
      aggregate, scenarios, buildCreationSteps: () => 'stub',
    }).aggregate,
    scenarios,
    inventoryManifest: readFixture('inventory_reuse_manifest.json'),
  }
}

const byName = (aggregate) => new Map(aggregate.strategy_objects.map((entry) => [entry.name, entry]))

describe('scopeDeferral', () => {
  it('deferOutOfScopeEntries stamps only clones owned by out-of-scope scenarios and undeferEntries flips exactly the delta back to pending', () => {
    const { aggregate, scenarios, inventoryManifest } = appliedFixture()
    const scenarioIdsA = scenarioIdsForExpression({
      expression: consumptionExpression(33), scenarios,
    })
    const scenarioIdsB = [...scenarioIdsA, 'scenario-36', 'scenario-37']
    const aliases = deferredCloneAliases({ aggregate, scenarioIds: scenarioIdsA })
    const deferredSet = new Set(DEFERRED_CLONE_ALIASES)
    const originalByName = byName(aggregate)

    expect(scenarioIdsA).toHaveLength(33)
    expect(aggregate.strategy_objects.filter((entry) => entry.source === 'clone')).toHaveLength(33)
    expect(aliases).toContain('RPT_NormalObjectPrompt__x36')
    expect(aliases).toEqual([...DEFERRED_CLONE_ALIASES])
    expect(SELECTED_CLONE_ALIASES.every((alias) => !aliases.includes(alias))).toBe(true)
    expect(aliases.every((alias) => originalByName.get(alias)?.source === 'clone')).toBe(true)
    expect(aliases.every((alias) => {
      const owner = originalByName.get(alias)?.clone_owner?.scenario_id ?? ''
      const digits = Number(owner.match(/(\d+)$/)?.[1] ?? 0)
      return digits > 33
    })).toBe(true)

    const deferred = deferOutOfScopeEntries({
      aggregate, deferredAliases: aliases, deferredAt: DEFERRED_AT,
    })
    const deferredByName = byName(deferred)
    for (const alias of aliases) {
      const entry = deferredByName.get(alias)
      expect(entry.status).toBe('out_of_scope')
      expect(entry.created).toBe(false)
      expect(entry.status_reason).toEqual({
        code: 'EXECUTION_SCOPE_DEFERRED',
        detail: `clone owner ${originalByName.get(alias).clone_owner.scenario_id} is outside the frozen execution scope`,
      })
      expect(entry.deferred_at).toBe(DEFERRED_AT)
    }
    for (const entry of aggregate.strategy_objects) {
      if (deferredSet.has(entry.name)) continue
      expect(deferredByName.get(entry.name)).toBe(entry)
    }

    const again = deferOutOfScopeEntries({
      aggregate: deferred, deferredAliases: aliases, deferredAt: DEFERRED_AT,
    })
    expect(JSON.stringify(again)).toBe(JSON.stringify(deferred))
    expect(deferOutOfScopeEntries({
      aggregate, deferredAliases: deferredCloneAliases({ aggregate, scenarioIds: null }), deferredAt: DEFERRED_AT,
    })).toBe(aggregate)

    const undeferred = undeferEntries({
      aggregate: deferred, scenarioIds: scenarioIdsB, undeferredAt: UNDEFERRED_AT, segment: 2,
    })
    const undeferredByName = byName(undeferred)
    for (const alias of UNDEFERRED_ALIASES) {
      const entry = undeferredByName.get(alias)
      expect(entry.status).toBe('pending')
      expect(entry).not.toHaveProperty('status_reason')
      expect(entry.undeferred_by).toEqual({ segment: 2, at: UNDEFERRED_AT })
    }
    for (const entry of deferred.strategy_objects) {
      if (UNDEFERRED_ALIASES.includes(entry.name)) continue
      expect(undeferredByName.get(entry.name)).toBe(entry)
    }

    const scoped = applyScopeToManifest({
      manifest: buildTestObjectManifest({
        aggregate: deferred, inventoryManifest, scenarios, runId: 'BCIN-9446', generatedAt: DEFERRED_AT,
      }),
      scenarioIds: scenarioIdsA,
    })
    const deferredRows = scoped.rows.filter((row) => row.scope === 'deferred').map((row) => row.alias)
    const selectedRows = scoped.rows.filter((row) => row.scope === 'selected').map((row) => row.alias)
    expect(deferredRows).toEqual([...DEFERRED_CLONE_ALIASES].sort())
    expect(selectedRows).toEqual(scoped.rows.map((row) => row.alias).filter((alias) => !deferredSet.has(alias)))
    expect(scoped.scope.deferred_aliases).toEqual([...DEFERRED_CLONE_ALIASES])
  })

  it('applyScopeToManifest marks deferred clone rows and leaves base rows selected', () => {
    const manifest = {
      rows: [
        { alias: 'BASE', kind: 'strategy_object' },
        { alias: 'CLONE_IN', kind: 'clone', clone_owner: { scenario_id: 'scenario-01' } },
        { alias: 'CLONE_OUT', kind: 'clone', clone_owner: { scenario_id: 'scenario-36' } },
        { alias: 'CLONE_BARE', kind: 'clone' },
      ],
      warnings: [],
    }
    const scoped = applyScopeToManifest({
      manifest,
      scenarioIds: ['scenario-01'],
      expression: 'scenario-01--Library-Report--consumption',
    })
    expect(scoped.rows.find((row) => row.alias === 'BASE').scope).toBe('selected')
    expect(scoped.rows.find((row) => row.alias === 'CLONE_IN').scope).toBe('selected')
    expect(scoped.rows.find((row) => row.alias === 'CLONE_OUT').scope).toBe('deferred')
    expect(scoped.rows.find((row) => row.alias === 'CLONE_BARE').scope).toBe('selected')
    expect(scoped.scope).toEqual({
      expression: 'scenario-01--Library-Report--consumption',
      scenario_ids: ['scenario-01'],
      deferred_aliases: ['CLONE_OUT'],
    })
    expect(scoped.warnings).toEqual([
      expect.objectContaining({ code: 'CLONE_OWNER_MISSING', alias: 'CLONE_BARE' }),
    ])
    expect(manifest.rows[2]).not.toHaveProperty('scope')
    const unscoped = applyScopeToManifest({ manifest, scenarioIds: null })
    expect(unscoped.rows.every((row) => row.scope === 'selected')).toBe(true)
    expect(unscoped.scope).toEqual({ expression: null, scenario_ids: null, deferred_aliases: [] })
  })
})
