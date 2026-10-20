import { describe, expect, it } from 'vitest'
import { evaluateDecisionsGate } from '../../lib/pipeline/testObjectDecisionsGate.mjs'
import { buildTestObjectManifest, testObjectManifestDigest } from '../../lib/object-provisioning/testObjectManifest.mjs'
import { renderTestObjectManifestMd } from '../../lib/object-provisioning/testObjectManifestMd.mjs'
import { applyExclusiveClones } from '../../lib/object-provisioning/exclusiveCloneApply.mjs'
import { buildCloneCreationSteps } from '../../lib/object-provisioning/cloneSteps.mjs'
import { ALIAS, STALE_SHA, readFixture, fixtureManifest } from './fixtures/decisionsGate.fixtures.mjs'

describe('test-object decisions document validation', () => {
  it('rejects a current JSON document that omits a selected unresolved manifest row', () => {
    const manifest = {
      schema_version: 1,
      rows: [{
        alias: ALIAS,
        kind: 'strategy_object',
        scope: 'selected',
        decision: 'unresolved',
        default_decision: 'unresolved',
      }],
    }
    const decisions = {
      schema_version: 1,
      manifest_sha256: testObjectManifestDigest(manifest),
      decided_by: 'operator',
      decisions: [],
    }

    expect(() => evaluateDecisionsGate({ manifest, decisionsJson: decisions })).toThrow(ALIAS)
  })

  it('rejects operator_provided without a valid object id and accepts a valid operator-provided decision', () => {
    const manifest = fixtureManifest()
    const decisionsForRows = (entry) => ({
      schema_version: 1,
      manifest_sha256: testObjectManifestDigest(manifest),
      decided_by: 'operator',
      decisions: manifest.rows.map((row) => (row.alias === ALIAS ? entry : {
        alias: row.alias,
        decision: row.decision,
      })),
    })

    expect(() => evaluateDecisionsGate({
      manifest,
      decisionsJson: decisionsForRows({ alias: ALIAS, decision: 'operator_provided' }),
    })).toThrow(ALIAS)

    expect(() => evaluateDecisionsGate({
      manifest,
      decisionsJson: decisionsForRows({
        alias: ALIAS,
        decision: 'operator_provided',
        object_id: 'ABC123',
      }),
    })).toThrow(ALIAS)

    expect(evaluateDecisionsGate({
      manifest,
      decisionsJson: decisionsForRows({
        alias: ALIAS,
        decision: 'operator_provided',
        object_id: 'ABCDEF0123456789ABCDEF0123456789',
      }),
    })).toMatchObject({ gate: 'resolved' })
  })

  it('requires every selected JSON row, permits omitted deferred rows, and validates supplied rows', () => {
    const manifest = {
      schema_version: 1,
      rows: [
        { alias: 'RPT_A', kind: 'strategy_object', scope: 'selected', decision: 'reuse_inventory' },
        { alias: 'RPT_B', kind: 'strategy_object', scope: 'selected', decision: 'create_new' },
        { alias: 'RPT_C__x01', kind: 'clone', scope: 'deferred', decision: 'unresolved' },
      ],
    }
    const document = (decisions) => ({
      schema_version: 1,
      manifest_sha256: testObjectManifestDigest(manifest),
      decisions,
    })
    const selected = [
      { alias: 'RPT_A', decision: 'reuse_inventory' },
      { alias: 'RPT_B', decision: 'create_new' },
    ]
    expect(() => evaluateDecisionsGate({
      manifest, decisionsJson: document(selected.slice(0, 1)), requiredAliases: ['RPT_A', 'RPT_B'],
    })).toThrow('RPT_B')
    expect(evaluateDecisionsGate({
      manifest, decisionsJson: document(selected), requiredAliases: ['RPT_A', 'RPT_B'],
    })).toMatchObject({ gate: 'resolved' })
    expect(() => evaluateDecisionsGate({ manifest, decisionsJson: document(selected) })).toThrow('RPT_C__x01')
    expect(evaluateDecisionsGate({
      manifest,
      decisionsJson: document([...selected, { alias: 'RPT_C__x01', decision: 'unresolved' }]),
      requiredAliases: ['RPT_A', 'RPT_B'],
    })).toMatchObject({ gate: 'resolved' })
    expect(() => evaluateDecisionsGate({
      manifest,
      decisionsJson: document([...selected, { alias: 'RPT_C__x01', decision: 'reuse_inventory' }]),
      requiredAliases: ['RPT_A', 'RPT_B'],
    })).toThrow('RPT_C__x01')
    expect(() => evaluateDecisionsGate({
      manifest,
      decisionsJson: document([...selected, { alias: 'RPT_A', decision: 'reuse_inventory' }]),
      requiredAliases: ['RPT_A', 'RPT_B'],
    })).toThrow('RPT_A')
    expect(() => evaluateDecisionsGate({
      manifest,
      decisionsJson: document([...selected, { alias: 'RPT_Unknown', decision: 'create_new' }]),
      requiredAliases: ['RPT_A', 'RPT_B'],
    })).toThrow('RPT_Unknown')
  })

  it('returns stale before validating JSON row completeness or operator metadata', () => {
    const manifest = fixtureManifest()
    expect(evaluateDecisionsGate({
      manifest,
      decisionsJson: {
        schema_version: 1,
        manifest_sha256: STALE_SHA,
        decisions: [{ alias: ALIAS, decision: 'operator_provided' }],
      },
      requiredAliases: [ALIAS],
    })).toMatchObject({ gate: 'blocked', code: 'TEST_OBJECTS_DECISIONS_STALE' })
  })

  it('decisions gate stays green when clone rows carry their default decision', () => {
    const scenarios = readFixture('scenarios.json')
    const manifest = buildTestObjectManifest({
      aggregate: applyExclusiveClones({
        aggregate: readFixture('objects_aggregate.json'),
        scenarios,
        buildCreationSteps: buildCloneCreationSteps,
      }).aggregate,
      inventoryManifest: readFixture('inventory_reuse_manifest.json'),
      scenarios,
      runId: 'BCIN-9446',
      generatedAt: '2026-09-16T00:00:00.000Z',
    })
    const clones = manifest.rows.filter((row) => row.kind === 'clone')
    expect(clones).toHaveLength(33)
    expect(clones.every((row) => row.decision === 'clone_from_inventory')).toBe(true)
    expect(evaluateDecisionsGate({ manifest })).toMatchObject({ gate: 'resolved' })
    expect(evaluateDecisionsGate({
      manifest, manifestMd: renderTestObjectManifestMd(manifest),
    })).toMatchObject({ gate: 'resolved', persist: false })
  })

})
