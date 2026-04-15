import { describe, it, expect } from 'vitest'
import {
  buildObjectManifest,
  deduplicateObjects,
  filterPlatformObjects,
  filterStandaloneObjects,
} from '../lib/objectManifest.mjs'

describe('objectManifest', () => {
  describe('deduplicateObjects', () => {
    it('removes duplicate objects by type + name', () => {
      const objects = [
        { object_type: 'report', object_name: 'Sales Report', creation_steps: 'create it' },
        { object_type: 'report', object_name: 'Sales Report', creation_steps: 'also create it' },
        { object_type: 'dashboard', object_name: 'Sales Report', creation_steps: 'different type' },
      ]
      const result = deduplicateObjects(objects)
      expect(result).toHaveLength(2)
      expect(result[0].object_type).toBe('report')
      expect(result[1].object_type).toBe('dashboard')
    })

    it('returns empty array for empty input', () => {
      expect(deduplicateObjects([])).toEqual([])
    })

    it('preserves first occurrence when duplicates exist', () => {
      const objects = [
        { object_type: 'prompt', object_name: 'Test Prompt', creation_steps: 'first' },
        { object_type: 'prompt', object_name: 'Test Prompt', creation_steps: 'second' },
      ]
      const result = deduplicateObjects(objects)
      expect(result[0].creation_steps).toBe('first')
    })
  })

  describe('buildObjectManifest', () => {
    it('collects objects from all scenarios', () => {
      const scenarios = [
        {
          id: 'scenario-01',
          needs_objects: [
            { object_type: 'report', object_name: 'R1', creation_steps: 'create R1', save_location: '/path' },
          ],
        },
        {
          id: 'scenario-02',
          needs_objects: [
            { object_type: 'dashboard', object_name: 'D1', creation_steps: 'create D1', save_location: '/path2' },
          ],
        },
      ]
      const result = buildObjectManifest(scenarios)
      expect(result.objects).toHaveLength(2)
      expect(result.objects[0].object_type).toBe('report')
      expect(result.objects[1].object_type).toBe('dashboard')
    })

    it('deduplicates shared objects across scenarios', () => {
      const shared = { object_type: 'report', object_name: 'Shared', creation_steps: 'once', save_location: '/s' }
      const scenarios = [
        { id: 'scenario-01', needs_objects: [shared] },
        { id: 'scenario-02', needs_objects: [{ ...shared }] },
      ]
      const result = buildObjectManifest(scenarios)
      expect(result.objects).toHaveLength(1)
    })

    it('tracks which scenarios need each object', () => {
      const obj = { object_type: 'report', object_name: 'R1', creation_steps: 'create', save_location: '/r1' }
      const scenarios = [
        { id: 'scenario-01', needs_objects: [obj] },
        { id: 'scenario-02', needs_objects: [{ ...obj }] },
        { id: 'scenario-03', needs_objects: [] },
      ]
      const result = buildObjectManifest(scenarios)
      expect(result.objects[0].needed_by).toEqual(['scenario-01', 'scenario-02'])
    })

    it('returns empty manifest when no objects needed', () => {
      const scenarios = [
        { id: 'scenario-01', needs_objects: [] },
        { id: 'scenario-02' },
      ]
      const result = buildObjectManifest(scenarios)
      expect(result.objects).toEqual([])
      expect(result.total).toBe(0)
    })

    it('handles scenarios with missing needs_objects', () => {
      const scenarios = [
        { id: 'scenario-01' },
        { id: 'scenario-02', needs_objects: undefined },
      ]
      const result = buildObjectManifest(scenarios)
      expect(result.objects).toEqual([])
    })

    it('preserves prereq_kind field when present', () => {
      const scenarios = [
        {
          id: 'scenario-01',
          needs_objects: [
            { object_type: 'test_data_file', object_name: 'test.txt', prereq_kind: 'standalone' },
          ],
        },
      ]
      const result = buildObjectManifest(scenarios)
      expect(result.objects[0].prereq_kind).toBe('standalone')
    })

    it('defaults prereq_kind to platform when missing', () => {
      const scenarios = [
        {
          id: 'scenario-01',
          needs_objects: [
            { object_type: 'report', object_name: 'R1', creation_steps: 'create' },
          ],
        },
      ]
      const result = buildObjectManifest(scenarios)
      expect(result.objects[0].prereq_kind).toBe('platform')
    })
  })

  describe('filterPlatformObjects', () => {
    it('returns only platform objects', () => {
      const objects = [
        { object_type: 'report', object_name: 'R1', prereq_kind: 'platform' },
        { object_type: 'test_data_file', object_name: 'test.txt', prereq_kind: 'standalone' },
        { object_type: 'dashboard', object_name: 'D1', prereq_kind: 'platform' },
      ]
      const result = filterPlatformObjects(objects)
      expect(result).toHaveLength(2)
      expect(result.every((o) => o.prereq_kind === 'platform')).toBe(true)
    })

    it('treats missing prereq_kind as platform', () => {
      const objects = [{ object_type: 'report', object_name: 'R1' }]
      expect(filterPlatformObjects(objects)).toHaveLength(1)
    })

    it('returns empty for all-standalone list', () => {
      const objects = [{ object_type: 'test_data_file', object_name: 'f.txt', prereq_kind: 'standalone' }]
      expect(filterPlatformObjects(objects)).toEqual([])
    })
  })

  describe('filterStandaloneObjects', () => {
    it('returns only standalone objects', () => {
      const objects = [
        { object_type: 'test_data_file', object_name: 'test.txt', prereq_kind: 'standalone' },
        { object_type: 'report', object_name: 'R1', prereq_kind: 'platform' },
      ]
      const result = filterStandaloneObjects(objects)
      expect(result).toHaveLength(1)
      expect(result[0].prereq_kind).toBe('standalone')
    })

    it('returns empty for all-platform list', () => {
      const objects = [{ object_type: 'report', object_name: 'R1', prereq_kind: 'platform' }]
      expect(filterStandaloneObjects(objects)).toEqual([])
    })

    it('handles empty input', () => {
      expect(filterStandaloneObjects([])).toEqual([])
    })
  })
})
