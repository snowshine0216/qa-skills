import { FOLDER, OID, CLONE_OID, ALIAS, BASE_NAME, SNAPSHOT, base, cloneFor, wrap, createdResult, nonCloneObj } from './cloneRecipe.fixtures.mjs'
// S2.4: clone Save-As route, oid fold, completeness, always-run Stage 5 pass.
import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { buildCloneCreationSteps } from '../../lib/object-provisioning/cloneSteps.mjs'
import { buildObjectCreatorPrompt } from '../../lib/object-provisioning/objectCreatorBuilder.mjs'
import { planObjectDispatch } from '../../lib/object-provisioning/objectDispatchPlan.mjs'
import { installObjectsManifest } from '../../lib/object-provisioning/objectsRepository.mjs'
import { cloneCompleteness, cloneIdentityFromResult, cloneSection, resolveCloneRoute, resolveCloneRoutes, resolveCloneRoutesOnce } from '../../lib/object-provisioning/cloneRecipe.mjs'

describe('cloneRecipe', () => {

  it('builds Save-As creation steps for a clone and folds the verified oid component back onto the entry', () => {
    const steps = buildCloneCreationSteps({
      alias: ALIAS,
      base,
      sourceObjectId: OID,
      folderPath: FOLDER,
    })
    expect(steps).toContain(OID)
    expect(steps).toContain('Save As')
    expect(steps).toContain(FOLDER)
    expect(steps).toContain(ALIAS)
    expect(steps).toContain('object_id')
    expect(steps).toContain('title')

    const cloneEntry = cloneFor()
    const aggregate = { strategy_objects: [base, cloneEntry], standalone_files: [] }
    const routed = resolveCloneRoute({
      entry: cloneEntry,
      aggregate,
      decision: 'clone_from_inventory',
    })
    expect(routed).toMatchObject({ route: 'save_as', sourceObjectId: OID })
    expect(routed.creationSteps).toBe(steps)
    expect(cloneIdentityFromResult({ result: createdResult })).toEqual({ object_id: CLONE_OID })
    expect(cloneIdentityFromResult({
      result: { components: [wrap('title', ALIAS), wrap('object_id', CLONE_OID, 'failed')] },
    })).toBeNull()
    expect(cloneIdentityFromResult({
      result: { components: [wrap('title', ALIAS), wrap('object_id', 'not-an-oid')] },
    })).toBeNull()
  })
})

describe('cloneRecipe', () => {

  it('resolveCloneRoute opens by name when the base has no oid, goes independent only on create_new, and depends_on defers dispatch until the base is created', () => {
    const nameless = { ...base, object_id: null }
    const cloneEntry = cloneFor(nameless)
    const aggregate = { strategy_objects: [nameless, cloneEntry], standalone_files: [] }
    const byName = resolveCloneRoute({
      entry: cloneEntry,
      aggregate,
      decision: 'clone_from_inventory',
    })
    expect(byName).toMatchObject({ route: 'save_as', sourceObjectId: null })
    expect(byName.creationSteps).toContain(BASE_NAME)
    expect(byName.creationSteps).toContain(FOLDER)

    const independent = resolveCloneRoute({
      entry: cloneEntry,
      aggregate,
      decision: 'create_new',
    })
    expect(independent).toEqual({
      route: 'independent',
      creationSteps: 'BASE STEPS',
      depends_on: [],
    })

    const blocked = planObjectDispatch({
      pending: [cloneEntry], createdIds: [], activeIds: [], laneLimit: 1, matrixActive: false,
    })
    expect(blocked.launches).toEqual([])
    expect(blocked.blocked).toEqual([{
        item: cloneEntry, reason: 'DEPENDENCY_UNMET', unmet: [BASE_NAME],
    }])

    const ready = planObjectDispatch({
      pending: [cloneEntry], createdIds: [BASE_NAME], activeIds: [], laneLimit: 1, matrixActive: false,
    })
    expect(ready.launches).toEqual([cloneEntry])
  })
})

describe('cloneRecipe', () => {

  it('resolveCloneRoutes is idempotent and runs on the default no-decisions path via resolveCloneRoutesOnce', async () => {
    const cloneEntry = cloneFor()
    const aggregate = { strategy_objects: [base, cloneEntry], standalone_files: [] }
    const first = resolveCloneRoutes({ aggregate, decisions: null })
    expect(first.changed).toBe(true)
    expect(first.aggregate).not.toBe(aggregate)
    const resolved = first.aggregate.strategy_objects.find((entry) => entry.name === ALIAS)
    expect(resolved.clone_route).toBe('save_as')
    expect(resolved.source_object_id).toBe(OID)

    const second = resolveCloneRoutes({ aggregate: first.aggregate, decisions: null })
    expect(second.changed).toBe(false)
    expect(second.aggregate).toBe(first.aggregate)

    expect(await resolveCloneRoutesOnce('/unused', null)).toBeNull()

    const runDir = mkdtempSync(join(tmpdir(), 'qbt-clone-routes-'))
    try {
      await installObjectsManifest(runDir, aggregate, { expectedFormat: 'missing' })
      const once = await resolveCloneRoutesOnce(runDir, aggregate)
      const onceClone = once.strategy_objects.find((entry) => entry.name === ALIAS)
      expect(onceClone.clone_route).toBe('save_as')
      expect(onceClone.source_object_id).toBe(OID)
      const again = await resolveCloneRoutesOnce(runDir, once)
      expect(again).toBe(once)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('cloneCompleteness marks a clone lacking a ready object_id component partial with CLONE_COMPONENT_MISSING', () => {
    const cloneEntry = cloneFor()
    expect(cloneCompleteness({
      entry: cloneEntry,
      result: { components: [wrap('title', ALIAS)] },
    })).toEqual({
      status: 'partial',
      errors: [{ code: 'CLONE_COMPONENT_MISSING', component_id: 'object_id' }],
    })
    expect(cloneCompleteness({ entry: base, result: createdResult })).toBeNull()
    expect(cloneCompleteness({ entry: cloneEntry, result: createdResult })).toBeNull()
  })
})

describe('cloneRecipe', () => {

  it('clone creator prompt renders the Clone of section and non-clone prompts are byte-identical', () => {
    expect(cloneSection(nonCloneObj)).toBe('')
    const nonClonePrompt = buildObjectCreatorPrompt(nonCloneObj, '/runs/R', { strategyTestRunDir: '/st', sessionOwnerDir: '/Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills' })
    const recordedCheckout = SNAPSHOT.match(/cd -- '([^']+)'/)?.[1]
    const stablePrompt = recordedCheckout ? nonClonePrompt.replaceAll(process.cwd(), recordedCheckout) : nonClonePrompt
    expect(stablePrompt).toBe(SNAPSHOT)
    expect(createHash('sha256').update(stablePrompt).digest('hex'))
    .toBe('ed46e0e9ddedc49ddbd8551b59634263486b681fa8d17902f769abe4793a9da0')

    const cloneEntry = cloneFor()
    const clonePrompt = buildObjectCreatorPrompt(cloneEntry, '/runs/R', { strategyTestRunDir: '/st', sessionOwnerDir: '/Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills' })
    expect(clonePrompt).toContain(`## Clone of ${BASE_NAME}`)
    expect(cloneSection(cloneEntry)).toContain(`## Clone of ${BASE_NAME}`)
  })
})
