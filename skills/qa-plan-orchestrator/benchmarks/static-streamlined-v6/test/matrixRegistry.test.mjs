import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { expandRegistry, validateMatrixInventory, validateRegistry } from '../lib/matrixRegistry.mjs'

const registryPath = new URL('../config/matrix-registry-v1.json', import.meta.url)
const registry = async () => JSON.parse(await readFile(registryPath, 'utf8'))

describe('matrix registry', () => {
  it('projects the complete source-anchored registry in stable order', async () => {
    const value = await registry()
    expect(value.rows).toHaveLength(9)
    expect(value.rows.map((row) => row.id)).toEqual([
      'model-state-transition', 'deployment-family', 'history-list-compatibility', 'exact-version-boundary',
      'locale-ui-state', 'biweb-saved-variant', 'empty-list-lifecycle', 'documentation-reconciliation', 'owner-bound-release-gate',
    ])
    expect(validateRegistry(value)).toEqual([])
    const inventory = expandRegistry(value)
    expect(inventory.matrix_registry_version).toBe(1)
    expect(inventory.coordinates.every((coordinate) => coordinate.source_anchors.length > 0)).toBe(true)
    expect(inventory.coordinates.map((coordinate) => coordinate.coordinate_id)).toEqual(
      [...inventory.coordinates.map((coordinate) => coordinate.coordinate_id)].sort(),
    )
  })

  it('expands each approved mode without inventing a tuple product', async () => {
    const inventory = expandRegistry(await registry())
    const coordinatesFor = (id) => inventory.coordinates.filter((coordinate) => coordinate.registry_id === id)
    expect(coordinatesFor('model-state-transition')).toHaveLength(3)
    expect(coordinatesFor('deployment-family')).toHaveLength(36)
    expect(coordinatesFor('history-list-compatibility')).toHaveLength(3)
    expect(coordinatesFor('exact-version-boundary')).toHaveLength(3)
    expect(coordinatesFor('locale-ui-state')).toHaveLength(21)
    expect(coordinatesFor('biweb-saved-variant')).toHaveLength(6)
    expect(coordinatesFor('empty-list-lifecycle')).toHaveLength(1)
    expect(coordinatesFor('documentation-reconciliation')).toHaveLength(2)
    expect(coordinatesFor('owner-bound-release-gate')).toHaveLength(15)
    expect(coordinatesFor('empty-list-lifecycle')[0].values.lifecycle).toEqual([
      'empty-before', 'create', 're-render', 'persisted-after',
    ])
  })

  it('rejects unanchored registry values and every projected-inventory mutation', async () => {
    const value = await registry()
    const inventory = expandRegistry(value)
    const unanchored = structuredClone(value)
    unanchored.rows[0].required_tuples[0].source_anchors = []
    expect(validateRegistry(unanchored)).toContain('model-state-transition has an unanchored required tuple')

    const missing = structuredClone(inventory)
    missing.coordinates.pop()
    expect(validateMatrixInventory(value, missing)).toContain('matrix_coordinate_missing')
    const extra = structuredClone(inventory)
    extra.coordinates.push({ ...extra.coordinates[0], coordinate_id: 'extra-coordinate' })
    expect(validateMatrixInventory(value, extra)).toContain('matrix_coordinate_extra')
    const duplicate = structuredClone(inventory)
    duplicate.coordinates[1] = structuredClone(duplicate.coordinates[0])
    expect(validateMatrixInventory(value, duplicate)).toContain('matrix_coordinate_duplicate')
    const reordered = structuredClone(inventory)
    reordered.coordinates.reverse()
    expect(validateMatrixInventory(value, reordered)).toContain('matrix_coordinate_order')
  })
})
