// S2.4: clone-row implied decisions and applyCloneDecision (CI-11, CI-12).
import { describe, expect, it } from 'vitest'
import { buildCloneEntry } from '../../lib/object-provisioning/exclusiveCloneApply.mjs'
import { buildCloneCreationSteps } from '../../lib/object-provisioning/cloneSteps.mjs'
import { testObjectManifestDigest } from '../../lib/object-provisioning/testObjectManifest.mjs'
import {
  applyCloneDecision,
  applyTestObjectDecisions,
  impliedDecisionOf,
} from '../../lib/object-provisioning/testObjectDecisionsApply.mjs'

const FOLDER = 'Shared Reports/BCIN-9446'
const OID = '0C8EF0EE9F4988A505BC08B2A2E1D2DD'
const OPERATOR_OID = 'ABCDEF0123456789ABCDEF0123456789'
const ALIAS = 'RPT_NormalObjectPrompt__x36'
const DECIDED_AT = '2026-09-16T12:00:00.000Z'

const base = {
  name: 'RPT_NormalObjectPrompt',
  object_id: null,
  folder_path: FOLDER,
  creation_steps: 'BASE STEPS',
  object_type: 'report',
  target_location: FOLDER,
  status: 'pending',
  created: false,
}

function cloneEntry() {
  return buildCloneEntry({
    base: { ...base, object_id: OID },
    clone: { alias: ALIAS, scenario_id: 'scenario-36', surface: null },
    creationSteps: buildCloneCreationSteps({
      alias: ALIAS,
      base: { ...base, object_id: OID },
      sourceObjectId: OID,
      folderPath: FOLDER,
    }),
  })
}

describe('applyCloneDecision', () => {
  it('impliedDecisionOf treats an untouched clone row as clone_from_inventory; applyCloneDecision refreshes route/steps/source_object_id, and operator_provided on a clone keeps source clone and marks it created', () => {
    const clone = cloneEntry()
    expect(impliedDecisionOf(clone)).toBe('clone_from_inventory')
    expect(impliedDecisionOf({ ...clone, clone_route: 'independent' })).toBe('create_new')

    const stampedBase = { ...base, object_id: OID, created: true, status: 'created' }
    const aggregate = { strategy_objects: [stampedBase, clone], standalone_files: [] }
    const saveAs = applyCloneDecision(clone, { decision: 'clone_from_inventory' }, DECIDED_AT, aggregate)
    expect(saveAs.clone_route).toBe('save_as')
    expect(saveAs.source_object_id).toBe(OID)
    expect(saveAs.creation_steps).toContain(OID)
    expect(saveAs.creation_steps).toContain('Save As')
    expect(saveAs.depends_on).toEqual(['RPT_NormalObjectPrompt'])

    const independent = applyCloneDecision(clone, { decision: 'create_new' }, DECIDED_AT, aggregate)
    expect(independent.clone_route).toBe('independent')
    expect(independent.creation_steps).toBe('BASE STEPS')
    expect(independent.depends_on).toEqual([])

    const provided = applyCloneDecision(clone, {
      decision: 'operator_provided',
      object_id: OPERATOR_OID,
      folder_path: `${FOLDER}/Operator`,
    }, DECIDED_AT, aggregate)
    expect(provided.source).toBe('clone')
    expect(provided.status).toBe('created')
    expect(provided.created).toBe(true)
    expect(provided.clone_route).toBe('operator_provided')
    expect(provided.decision_source).toBe('operator')
    expect(provided.object_id).toBe(OPERATOR_OID)
    expect(provided.folder_path).toBe(`${FOLDER}/Operator`)

    const pendingClone = buildCloneEntry({
      base,
      clone: { alias: ALIAS, scenario_id: 'scenario-36', surface: null },
      creationSteps: buildCloneCreationSteps({
        alias: ALIAS, base, sourceObjectId: null, folderPath: FOLDER,
      }),
    })
    const twoPassAggregate = { strategy_objects: [pendingClone, base], standalone_files: [] }
    const manifest = {
      rows: [
        { alias: base.name, kind: 'strategy_object' },
        { alias: ALIAS, kind: 'clone' },
      ],
    }
    const decisions = {
      schema_version: 1,
      manifest_sha256: testObjectManifestDigest(manifest),
      decided_by: 'operator',
      decided_at: DECIDED_AT,
      decisions: [
        { alias: base.name, decision: 'operator_provided', object_id: OID, folder_path: FOLDER },
        { alias: ALIAS, decision: 'clone_from_inventory' },
      ],
    }
    const applied = applyTestObjectDecisions({ aggregate: twoPassAggregate, decisions, manifest })
    const stampedClone = applied.aggregate.strategy_objects.find((entry) => entry.name === ALIAS)
    expect(stampedClone.source_object_id).toBe(OID)
    expect(stampedClone.clone_route).toBe('save_as')
    expect(applied.aggregate.strategy_objects.find((entry) => entry.name === base.name).object_id).toBe(OID)
  })
})

function decisionsFor(manifest, entries) {
  return {
    schema_version: 1,
    manifest_sha256: testObjectManifestDigest(manifest),
    decided_by: 'operator',
    decided_at: DECIDED_AT,
    decisions: entries,
  }
}

describe('applyTestObjectDecisions scope and created guards', () => {
  it('applyTestObjectDecisions never stamps a created or partial entry and records a divergent carried decision as a warning', () => {
    const created = { ...cloneEntry(), created: true, status: 'created' }
    const partial = { ...cloneEntry(), name: 'RPT_Partial__x36', created: false, status: 'partial' }
    const aggregate = { strategy_objects: [created, partial], standalone_files: [] }
    const manifest = {
      rows: [
        { alias: created.name, kind: 'clone' },
        { alias: partial.name, kind: 'clone' },
      ],
    }
    const result = applyTestObjectDecisions({
      aggregate,
      manifest,
      decisions: decisionsFor(manifest, [
        { alias: created.name, decision: 'create_new' },
        { alias: partial.name, decision: 'operator_provided', object_id: OPERATOR_OID, folder_path: `${FOLDER}/Operator` },
      ]),
    })
    expect(result.aggregate.strategy_objects[0]).toBe(created)
    expect(result.aggregate.strategy_objects[1]).toBe(partial)
    expect(result.changes.warnings).toEqual([
      { code: 'DECISION_IGNORED_CREATED_ENTRY', alias: created.name, decision: 'create_new', implied: 'clone_from_inventory' },
      { code: 'DECISION_IGNORED_CREATED_ENTRY', alias: partial.name, decision: 'operator_provided', implied: 'clone_from_inventory' },
    ])
  })

  it('applyTestObjectDecisions leaves a created clone with a matching carried decision reference-equal', () => {
    const created = { ...cloneEntry(), created: true, status: 'created' }
    const aggregate = { strategy_objects: [created], standalone_files: [] }
    const manifest = { rows: [{ alias: ALIAS, kind: 'clone' }] }
    const result = applyTestObjectDecisions({
      aggregate,
      manifest,
      decisions: decisionsFor(manifest, [{ alias: ALIAS, decision: 'clone_from_inventory' }]),
    })
    expect(result.aggregate.strategy_objects[0]).toBe(created)
    expect(result.changes).toEqual([])
    expect(result.changes.warnings).toEqual([])
  })

  it('applyTestObjectDecisions never flips an EXECUTION_SCOPE_DEFERRED entry back to pending', () => {
    const deferred = {
      ...cloneEntry(),
      status: 'out_of_scope',
      created: false,
      status_reason: {
        code: 'EXECUTION_SCOPE_DEFERRED',
        detail: 'clone owner scenario-36 is outside the frozen execution scope',
      },
    }
    const aggregate = { strategy_objects: [deferred], standalone_files: [] }
    const manifest = { rows: [{ alias: ALIAS, kind: 'clone', scope: 'deferred', decision: 'unresolved' }] }
    const createNew = applyTestObjectDecisions({
      aggregate,
      manifest,
      decisions: decisionsFor(manifest, [{ alias: ALIAS, decision: 'create_new' }]),
    })
    expect(createNew.aggregate.strategy_objects[0]).toBe(deferred)
    expect(createNew.aggregate.strategy_objects[0].status).toBe('out_of_scope')
    expect(createNew.changes).toEqual([])

    const unresolved = applyTestObjectDecisions({
      aggregate,
      manifest,
      decisions: decisionsFor(manifest, [{ alias: ALIAS, decision: 'unresolved' }]),
    })
    expect(unresolved.aggregate.strategy_objects[0]).toBe(deferred)
  })
})
