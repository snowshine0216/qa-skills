import { describe, expect, it } from 'vitest'
import { applyInventoryReuse } from '../../lib/object-provisioning/inventoryReuseDecision.mjs'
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
    const manifest = { selected: [{
      name: 'Reusable Dashboard', object_id: 'abc', folder_path: 'Shared Reports/BCIN-8194', decision: 'reuse',
    }] }
    const resolved = applyInventoryReuse(aggregate, manifest)
    expect(resolved.strategy_objects[0]).toMatchObject({
      created: true, reused_from_inventory: true, object_id: 'abc', folder_path: 'Shared Reports/BCIN-8194',
    })
    expect(splitPendingItems(resolved, () => 0).strategyObjects.map((row) => row.name)).toEqual(['New Dashboard'])
  })
})
