import { describe, it, expect } from 'vitest'
import { INVENTORY_CATEGORIES, SHARD_FILES, categoryForObjectType, partitionObjects, assembleObjects } from '../lib/inventoryLayout.mjs'

const object = (name, object_type) => ({ name, object_type, folder_path: 'Shared Reports' })

describe('inventoryLayout', () => {
  it('defines the exact categories and filenames', () => {
    expect(INVENTORY_CATEGORIES).toEqual(['report', 'dashboard', 'document', 'user', 'others'])
    expect(SHARD_FILES).toEqual({ report: 'report.json', dashboard: 'dashboard.json', document: 'document.json', user: 'user.json', others: 'others.json' })
  })

  it.each([
    ['report', 'report'], ['dashboard', 'dashboard'], ['document', 'document'], ['user', 'user'],
    ['prompt', 'others'], ['filter', 'others'], ['theme', 'others'], ['future', 'others'], ['', 'others'], [undefined, 'others'],
  ])('routes %s to %s', (type, category) => expect(categoryForObjectType(type)).toBe(category))

  it('partitions immutably and restores global order', () => {
    const objects = [object('D1', 'dashboard'), object('R1', 'report'), object('P1', 'prompt')]
    const snapshot = structuredClone(objects)
    const shards = partitionObjects(objects)
    expect(shards.dashboard).toEqual([{ position: 0, object: objects[0] }])
    expect(shards.report).toEqual([{ position: 1, object: objects[1] }])
    expect(shards.others).toEqual([{ position: 2, object: objects[2] }])
    expect(shards.user).toEqual([])
    expect(assembleObjects(shards)).toEqual(objects)
    expect(objects).toEqual(snapshot)
  })

  it('rejects duplicate, gapped, negative, non-integer, and wrong-category entries', () => {
    const empty = () => Object.fromEntries(INVENTORY_CATEGORIES.map((category) => [category, []]))
    const duplicate = empty()
    duplicate.report = [{ position: 0, object: object('R', 'report') }]
    duplicate.dashboard = [{ position: 0, object: object('D', 'dashboard') }]
    expect(() => assembleObjects(duplicate)).toThrow(/INVENTORY_LAYOUT_INVALID/)
    for (const position of [1, -1, 0.5]) {
      const shards = empty()
      shards.report = [{ position, object: object('R', 'report') }]
      expect(() => assembleObjects(shards)).toThrow(/INVENTORY_LAYOUT_INVALID/)
    }
    const wrong = empty()
    wrong.report = [{ position: 0, object: object('D', 'dashboard') }]
    expect(() => assembleObjects(wrong)).toThrow(/wrong category/i)
  })
})
