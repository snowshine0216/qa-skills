import { describe, it, expect } from 'vitest'
import {
  classifyPrereqKind,
  extractImplicitPrerequisites,
  mergePrerequisites,
  matchExistingFiles,
  buildPrerequisiteInventory,
  formatPrerequisiteSection,
  buildPrerequisitePromptContext,
} from '../lib/prerequisiteAnalyzer.mjs'

describe('prerequisiteAnalyzer', () => {
  describe('classifyPrereqKind', () => {
    it('returns standalone for test_data_file', () => {
      expect(classifyPrereqKind('test_data_file')).toBe('standalone')
    })

    it('returns platform for dashboard', () => {
      expect(classifyPrereqKind('dashboard')).toBe('platform')
    })

    it('returns platform for report', () => {
      expect(classifyPrereqKind('report')).toBe('platform')
    })

    it('returns platform for prompt', () => {
      expect(classifyPrereqKind('prompt')).toBe('platform')
    })

    it('returns platform for document', () => {
      expect(classifyPrereqKind('document')).toBe('platform')
    })

    it('returns platform for unknown types', () => {
      expect(classifyPrereqKind('something_else')).toBe('platform')
    })

    it('returns platform for undefined input', () => {
      expect(classifyPrereqKind(undefined)).toBe('platform')
    })
  })

  describe('extractImplicitPrerequisites', () => {
    it('extracts .txt file prerequisite from step action', () => {
      const parsed = {
        scenarios: [
          {
            id: 'scenario-01',
            steps: [
              { action: 'Prepare .txt file with 5 known values, one per line', expected: 'File ready' },
              { action: 'Click Import file...', expected: 'Dialog opens' },
            ],
          },
        ],
      }
      const result = extractImplicitPrerequisites(parsed)
      expect(result).toHaveLength(1)
      expect(result[0].object_type).toBe('test_data_file')
      expect(result[0].file_extension).toBe('.txt')
      expect(result[0].needed_by).toContain('scenario-01')
    })

    it('extracts .xlsx file prerequisite', () => {
      const parsed = {
        scenarios: [
          {
            id: 'scenario-02',
            steps: [
              { action: 'Prepare .xlsx file with 10,000 values in one column', expected: 'File ready' },
            ],
          },
        ],
      }
      const result = extractImplicitPrerequisites(parsed)
      expect(result).toHaveLength(1)
      expect(result[0].file_extension).toBe('.xlsx')
    })

    it('extracts .csv file prerequisite', () => {
      const parsed = {
        scenarios: [
          {
            id: 'scenario-03',
            steps: [
              { action: 'Prepare .csv with 10 comma-separated values', expected: 'File ready' },
            ],
          },
        ],
      }
      const result = extractImplicitPrerequisites(parsed)
      expect(result).toHaveLength(1)
      expect(result[0].file_extension).toBe('.csv')
    })

    it('extracts multiple prerequisites from different scenarios', () => {
      const parsed = {
        scenarios: [
          {
            id: 'scenario-01',
            steps: [{ action: 'Prepare .txt file with 5 values', expected: '' }],
          },
          {
            id: 'scenario-02',
            steps: [{ action: 'Prepare .xlsx file with 10,000 values', expected: '' }],
          },
        ],
      }
      const result = extractImplicitPrerequisites(parsed)
      expect(result).toHaveLength(2)
    })

    it('returns empty array for scenarios with no file prerequisites', () => {
      const parsed = {
        scenarios: [
          {
            id: 'scenario-01',
            steps: [
              { action: 'Navigate to the report page', expected: 'Page loads' },
              { action: 'Click import button', expected: 'Dialog opens' },
            ],
          },
        ],
      }
      const result = extractImplicitPrerequisites(parsed)
      expect(result).toEqual([])
    })

    it('returns empty array for empty scenarios', () => {
      expect(extractImplicitPrerequisites({ scenarios: [] })).toEqual([])
    })

    it('returns empty array for nil input', () => {
      expect(extractImplicitPrerequisites(null)).toEqual([])
      expect(extractImplicitPrerequisites(undefined)).toEqual([])
    })

    it('preserves the description from the step action text', () => {
      const parsed = {
        scenarios: [
          {
            id: 'scenario-01',
            steps: [{ action: 'Prepare .txt file with exactly 300 values', expected: '' }],
          },
        ],
      }
      const result = extractImplicitPrerequisites(parsed)
      expect(result[0].description).toBe('Prepare .txt file with exactly 300 values')
    })

    it('deduplicates identical prerequisites across scenarios', () => {
      const parsed = {
        scenarios: [
          {
            id: 'scenario-01',
            steps: [{ action: 'Prepare .txt file with 5 known values, one per line', expected: '' }],
          },
          {
            id: 'scenario-02',
            steps: [{ action: 'Prepare .txt file with 5 known values, one per line', expected: '' }],
          },
        ],
      }
      const result = extractImplicitPrerequisites(parsed)
      expect(result).toHaveLength(1)
      expect(result[0].needed_by).toEqual(['scenario-01', 'scenario-02'])
    })
  })

  describe('mergePrerequisites', () => {
    it('combines explicit and implicit prerequisites', () => {
      const explicit = [
        { object_type: 'test_data_file', object_name: 'test_5values.txt', prereq_kind: 'standalone' },
      ]
      const implicit = [
        { object_type: 'test_data_file', object_name: 'implicit_file.csv', prereq_kind: 'standalone' },
      ]
      const result = mergePrerequisites(explicit, implicit)
      expect(result).toHaveLength(2)
    })

    it('prefers explicit over implicit for duplicates', () => {
      const explicit = [
        { object_type: 'test_data_file', object_name: 'test_5values.txt', prereq_kind: 'standalone', ready: true },
      ]
      const implicit = [
        { object_type: 'test_data_file', object_name: 'test_5values.txt', prereq_kind: 'standalone', ready: false },
      ]
      const result = mergePrerequisites(explicit, implicit)
      expect(result).toHaveLength(1)
      expect(result[0].ready).toBe(true)
    })

    it('handles empty explicit list', () => {
      const implicit = [{ object_type: 'test_data_file', object_name: 'file.txt' }]
      expect(mergePrerequisites([], implicit)).toEqual(implicit)
    })

    it('handles empty implicit list', () => {
      const explicit = [{ object_type: 'test_data_file', object_name: 'file.txt' }]
      expect(mergePrerequisites(explicit, [])).toEqual(explicit)
    })
  })

  describe('matchExistingFiles', () => {
    it('marks matching files as ready', () => {
      const prereqs = [
        { object_type: 'test_data_file', object_name: 'test_5values.txt', ready: false },
        { object_type: 'test_data_file', object_name: 'unknown_file.txt', ready: false },
      ]
      const existingFiles = ['test_5values.txt', 'test_10values.csv']
      const result = matchExistingFiles(prereqs, existingFiles)
      expect(result[0].ready).toBe(true)
      expect(result[1].ready).toBe(false)
    })

    it('does not mutate input', () => {
      const prereqs = [{ object_type: 'test_data_file', object_name: 'f.txt', ready: false }]
      const result = matchExistingFiles(prereqs, ['f.txt'])
      expect(prereqs[0].ready).toBe(false)
      expect(result[0].ready).toBe(true)
    })

    it('handles empty file list', () => {
      const prereqs = [{ object_type: 'test_data_file', object_name: 'f.txt', ready: false }]
      const result = matchExistingFiles(prereqs, [])
      expect(result[0].ready).toBe(false)
    })

    it('handles empty prerequisites', () => {
      expect(matchExistingFiles([], ['f.txt'])).toEqual([])
    })
  })

  describe('buildPrerequisiteInventory', () => {
    it('separates standalone and platform prerequisites', () => {
      const prereqs = [
        { object_type: 'test_data_file', object_name: 'test.txt', prereq_kind: 'standalone', ready: true },
        { object_type: 'dashboard', object_name: 'Dashboard-1', prereq_kind: 'platform', ready: false },
      ]
      const inventory = buildPrerequisiteInventory(prereqs)
      expect(inventory.standalone).toHaveLength(1)
      expect(inventory.platform).toHaveLength(1)
      expect(inventory.summary.total).toBe(2)
      expect(inventory.summary.ready).toBe(1)
      expect(inventory.summary.pending).toBe(1)
    })

    it('returns empty inventory for empty input', () => {
      const inventory = buildPrerequisiteInventory([])
      expect(inventory.standalone).toEqual([])
      expect(inventory.platform).toEqual([])
      expect(inventory.summary.total).toBe(0)
      expect(inventory.summary.ready).toBe(0)
    })
  })

  describe('formatPrerequisiteSection', () => {
    it('formats inventory as markdown table', () => {
      const inventory = {
        standalone: [
          { object_type: 'test_data_file', object_name: 'test_5values.txt', ready: true },
        ],
        platform: [
          { object_type: 'dashboard', object_name: 'DashA', ready: false },
        ],
        summary: { total: 2, ready: 1, pending: 1 },
      }
      const md = formatPrerequisiteSection(inventory)
      expect(md).toContain('## Test Prerequisites')
      expect(md).toContain('test_5values.txt')
      expect(md).toContain('DashA')
      expect(md).toContain('✅')
      expect(md).toContain('⏳')
    })

    it('returns empty section for empty inventory', () => {
      const inventory = { standalone: [], platform: [], summary: { total: 0, ready: 0, pending: 0 } }
      const md = formatPrerequisiteSection(inventory)
      expect(md).toContain('No prerequisites detected')
    })
  })

  describe('buildPrerequisitePromptContext', () => {
    it('builds prompt context with file references', () => {
      const inventory = {
        standalone: [
          { object_type: 'test_data_file', object_name: 'test_5values.txt', ready: true },
        ],
        platform: [],
        summary: { total: 1, ready: 1, pending: 0 },
      }
      const ctx = buildPrerequisitePromptContext(inventory)
      expect(ctx).toContain('test_5values.txt')
      expect(ctx).toContain('Do NOT write')
      expect(ctx).toContain('Reference prerequisites by name')
    })

    it('returns empty string for empty inventory', () => {
      const inventory = { standalone: [], platform: [], summary: { total: 0, ready: 0, pending: 0 } }
      expect(buildPrerequisitePromptContext(inventory)).toBe('')
    })
  })
})
