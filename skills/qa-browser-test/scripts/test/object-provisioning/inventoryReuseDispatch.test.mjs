import { describe, expect, it } from 'vitest'
import { applyInventoryReuse, reconcileInventoryReuseManifest } from '../../lib/object-provisioning/inventoryReuseDecision.mjs'
import { splitPendingItems } from '../../lib/object-provisioning/objectPendingSelection.mjs'

describe('inventory reuse dispatch', () => {
  it('locks selected inventory objects as created and excludes them from Stage 5 work', () => {
    const aggregate = {
      standalone_files: [],
      strategy_objects: [
        { name: 'Reusable Dashboard', object_type: 'dashboard', created: false },
        { name: 'New Dashboard', object_type: 'dashboard', created: false },
      ],
    }
    const manifest = { status: 'valid', selected: [], rejected: [], candidates: [{
      name: 'Reusable Dashboard', object_type: 'dashboard', object_id: 'abc',
      folder_path: 'Shared Reports/BCIN-8194', reuse_eligible: true,
    }] }
    const reconciled = reconcileInventoryReuseManifest(aggregate, manifest)
    const resolved = applyInventoryReuse(aggregate, reconciled)
    expect(reconciled.selected).toEqual([expect.objectContaining({
      name: 'Reusable Dashboard', object_type: 'dashboard', decision: 'reuse', decision_source: 'required_aggregate',
    })])
    expect(resolved.strategy_objects[0]).toMatchObject({
      created: true, reused_from_inventory: true, object_id: 'abc', folder_path: 'Shared Reports/BCIN-8194',
    })
    expect(splitPendingItems(resolved, () => 0).strategyObjects.map((row) => row.name)).toEqual(['New Dashboard'])
  })

  it('does not apply a same-named inventory object of a different type or an unused candidate', () => {
    const aggregate = { standalone_files: [], strategy_objects: [
      { name: 'Shared Name', object_type: 'report', created: false },
    ] }
    const manifest = { status: 'valid', selected: [], rejected: [], candidates: [
      { name: 'Shared Name', object_type: 'dashboard', object_id: 'wrong', reuse_eligible: true },
      { name: 'Unused Report', object_type: 'report', object_id: 'unused', reuse_eligible: true },
    ] }
    const reconciled = reconcileInventoryReuseManifest(aggregate, manifest)
    expect(reconciled.selected).toEqual([])
    expect(applyInventoryReuse(aggregate, reconciled).strategy_objects[0]).toMatchObject({ created: false })
  })

  it('applyInventoryReuse and reconcileInventoryReuseManifest leave a source clone entry unchanged even when inventory lists its alias', () => {
    const clone = {
      name: 'RPT_NormalObjectPrompt__x36',
      object_type: 'report',
      source: 'clone',
      created: false,
      status: 'pending',
      folder_path: 'Shared Reports/BCIN-9446',
    }
    const aggregate = { standalone_files: [], strategy_objects: [clone] }
    const manifest = {
      status: 'valid', selected: [], rejected: [],
      candidates: [{
        name: clone.name, object_type: 'report', object_id: 'abc',
        folder_path: 'Shared Reports/BCIN-9446', reuse_eligible: true,
      }],
    }
    const reconciled = reconcileInventoryReuseManifest(aggregate, manifest)
    expect(reconciled.selected).toEqual([])
    expect(applyInventoryReuse(aggregate, reconciled).strategy_objects[0]).toEqual(clone)

    const listed = {
      status: 'valid',
      selected: [{
        name: clone.name, object_type: 'report', object_id: 'abc',
        folder_path: 'Shared Reports/BCIN-9446', decision: 'reuse',
      }],
    }
    const forced = applyInventoryReuse(aggregate, listed).strategy_objects[0]
    expect(forced).toMatchObject({ source: 'clone', created: false, status: 'pending' })
    expect(forced.reused_from_inventory).not.toBe(true)
    expect(forced.object_id).toBeUndefined()
  })
})
