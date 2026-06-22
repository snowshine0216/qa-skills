import { describe, it, expect } from 'vitest'
import { resultToInventoryObject } from '../lib/resultToInventory.mjs'

const ctx = {
  objectType: 'dashboard', folderPath: 'Shared Reports/BCED-4819', owner: 'mstr1',
  project: 'MicroStrategy Tutorial', runId: 'run-42', featureTags: ['BCED-4819'],
  capturedAt: '2026-06-22T00:00:00Z',
}

describe('resultToInventoryObject', () => {
  it('builds a source:"created" object from a created result', () => {
    const result = { object_name: 'QA-Foo', status: 'created', location: 'GUID-9', completed_at: '2026-06-22T00:01:00Z' }
    const obj = resultToInventoryObject(result, { ...ctx, objectId: 'GUID-9' })
    expect(obj).toEqual({
      name: 'QA-Foo',
      object_type: 'dashboard',
      object_id: 'GUID-9',
      folder_path: 'Shared Reports/BCED-4819',
      owner: 'mstr1',
      project: 'MicroStrategy Tutorial',
      capabilities: [],
      open_url: null,
      source: 'created',
      created_by_run: 'run-42',
      feature_tags: ['BCED-4819'],
      captured_at: '2026-06-22T00:00:00Z',
      last_seen_at: '2026-06-22T00:00:00Z',
      deep: true,
    })
  })

  it('returns null for non-created status', () => {
    expect(resultToInventoryObject({ object_name: 'QA-Foo', status: 'partial' }, ctx)).toBeNull()
    expect(resultToInventoryObject({ object_name: 'QA-Foo', status: 'failed' }, ctx)).toBeNull()
  })

  it('returns null when object_name is missing', () => {
    expect(resultToInventoryObject({ status: 'created' }, ctx)).toBeNull()
  })

  it('marks deep:false when no id/url/capabilities are known', () => {
    const obj = resultToInventoryObject({ object_name: 'QA-Bar', status: 'created' }, ctx)
    expect(obj.deep).toBe(false)
    expect(obj.object_id).toBeNull()
  })
})
