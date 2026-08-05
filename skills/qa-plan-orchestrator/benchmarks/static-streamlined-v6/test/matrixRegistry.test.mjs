import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { expandRegistry, sourceEvidenceFromSnapshot, validateMatrixInventory, validateRegistry, validateRegistryBytes } from '../lib/matrixRegistry.mjs'

const registryPath = new URL('../config/matrix-registry-v1.json', import.meta.url)
const registry = async () => JSON.parse(await readFile(registryPath, 'utf8'))
const sourceRoot = new URL('../fixtures/source/', import.meta.url)
const sourceEvidence = async () => sourceEvidenceFromSnapshot(
  JSON.parse(await readFile(new URL('source_snapshot.json', sourceRoot), 'utf8')),
  async (path) => readFile(join(sourceRoot.pathname, 'sources', path)),
)

describe('matrix registry', () => {
  it('projects the complete source-anchored registry in stable order', async () => {
    const value = await registry()
    const evidence = await sourceEvidence()
    expect(value.rows).toHaveLength(9)
    expect(value.rows.map((row) => row.id)).toEqual([
      'model-state-transition', 'deployment-family', 'history-list-compatibility', 'exact-version-boundary',
      'locale-ui-state', 'biweb-saved-variant', 'empty-list-lifecycle', 'documentation-reconciliation', 'owner-bound-release-gate',
    ])
    expect(validateRegistryBytes(await readFile(registryPath))).toEqual([])
    expect(validateRegistry(value, evidence)).toEqual([])
    const inventory = expandRegistry(value, evidence)
    expect(inventory.matrix_registry_version).toBe(1)
    expect(inventory.coordinates.every((coordinate) => coordinate.source_anchors.length > 0)).toBe(true)
    expect(inventory.blocking_source_gaps.map((gap) => gap.id)).toEqual([
      'locale-shipped-and-fallback-manifest', 'owner-bound-release-evidence',
    ])
    expect(inventory.coordinates.map((coordinate) => coordinate.coordinate_id)).toEqual(
      [...inventory.coordinates.map((coordinate) => coordinate.coordinate_id)].sort(),
    )
  })

  it('expands each approved mode without inventing a tuple product', async () => {
    const inventory = expandRegistry(await registry(), await sourceEvidence())
    const coordinatesFor = (id) => inventory.coordinates.filter((coordinate) => coordinate.registry_id === id)
    expect(coordinatesFor('model-state-transition')).toHaveLength(3)
    expect(coordinatesFor('deployment-family')).toHaveLength(36)
    expect(coordinatesFor('history-list-compatibility')).toHaveLength(3)
    expect(coordinatesFor('exact-version-boundary')).toHaveLength(3)
    expect(coordinatesFor('locale-ui-state')).toHaveLength(0)
    expect(coordinatesFor('biweb-saved-variant')).toHaveLength(6)
    expect(coordinatesFor('empty-list-lifecycle')).toHaveLength(1)
    expect(coordinatesFor('documentation-reconciliation')).toHaveLength(2)
    expect(coordinatesFor('owner-bound-release-gate')).toHaveLength(0)
    expect(coordinatesFor('empty-list-lifecycle')[0].values.lifecycle).toEqual([
      'empty-before', 'create', 're-render', 'persisted-after',
    ])
  })

  it('rejects unanchored registry values and every projected-inventory mutation', async () => {
    const value = await registry()
    const evidence = await sourceEvidence()
    const inventory = expandRegistry(value, evidence)
    const unanchored = structuredClone(value)
    unanchored.rows[0].required_tuples[0].source_anchors = []
    expect(validateRegistry(unanchored, evidence)).toContain('model-state-transition has an unanchored required tuple')
    const wrongFamily = structuredClone(value)
    wrongFamily.rows[0].required_tuples[0].source_anchors[0].family = 'figma'
    expect(validateRegistry(wrongFamily, evidence)).toContain('model-state-transition source anchor family is not allowed')
    const mutatedBytes = Buffer.from((await readFile(registryPath, 'utf8')).replace('"identity"', '"identity-mutated"'))
    expect(validateRegistryBytes(mutatedBytes)).toContain('matrix registry digest does not match the pinned contract')

    const missing = structuredClone(inventory)
    missing.coordinates.pop()
    expect(validateMatrixInventory(value, missing, evidence)).toContain('matrix_coordinate_missing')
    const extra = structuredClone(inventory)
    extra.coordinates.push({ ...extra.coordinates[0], coordinate_id: 'extra-coordinate' })
    expect(validateMatrixInventory(value, extra, evidence)).toContain('matrix_coordinate_extra')
    const duplicate = structuredClone(inventory)
    duplicate.coordinates[1] = structuredClone(duplicate.coordinates[0])
    expect(validateMatrixInventory(value, duplicate, evidence)).toContain('matrix_coordinate_duplicate')
    const reordered = structuredClone(inventory)
    reordered.coordinates.reverse()
    expect(validateMatrixInventory(value, reordered, evidence)).toContain('matrix_coordinate_order')
    const tampered = structuredClone(inventory)
    tampered.matrix_registry_version = 2
    tampered.coordinates[0].values = { tampered: true }
    tampered.coordinates[0].source_anchors = [{ family: 'bogus', path: 'missing', locator: 'missing' }]
    expect(validateMatrixInventory(value, tampered, evidence)).toContain('matrix_inventory_version')
    expect(validateMatrixInventory(value, tampered, evidence)).toContain('matrix_coordinate_mismatch')
    expect(validateMatrixInventory(value, inventory, evidence)).toContain('source_gap')
  })
})
