// Tests for progressBuilder.mjs — pure functions for BCED-4945 format progress documents.

import { describe, it, expect } from 'vitest'
import {
  buildProgressHeader,
  buildObjectsSection,
  buildTestDataSection,
  buildTestMatrixSection,
  buildProgressDocument,
  updateTestResult,
} from '../../lib/progress-tracking/progressBuilder.mjs'

const ENV_INFO = { url: 'https://test.example.com/Library/', user: 'mstr1', project: 'Tutorial' }

describe('buildProgressHeader', () => {
  it('TC-1: generates environment table with URL, user, project', () => {
    const header = buildProgressHeader(ENV_INFO, 'BCED-1234')
    expect(header).toContain('BCED-1234')
    expect(header).toContain('https://test.example.com/Library/')
    expect(header).toContain('mstr1')
    expect(header).toContain('Tutorial')
  })

  it('TC-2: includes status line', () => {
    const header = buildProgressHeader(ENV_INFO, 'FEAT-99')
    expect(header).toContain('PENDING')
  })
})

describe('buildObjectsSection', () => {
  it('TC-3: generates platform objects table', () => {
    const objects = [
      { object_type: 'dashboard', object_name: 'QA-Import-Dashboard', ready: false, save_location: 'Shared Reports/BCED-1234' },
      { object_type: 'report', object_name: 'QA-Import-Report', ready: true, save_location: 'Shared Reports/BCED-1234' },
    ]
    const section = buildObjectsSection(objects)
    expect(section).toContain('QA-Import-Dashboard')
    expect(section).toContain('QA-Import-Report')
    expect(section).toContain('dashboard')
    expect(section).toContain('Pending')
    expect(section).toContain('Created')
  })

  it('TC-4: returns empty string for empty objects', () => {
    expect(buildObjectsSection([])).toBe('')
  })
})

describe('buildTestDataSection', () => {
  it('TC-5: generates test data files table', () => {
    const files = [
      { object_name: 'test_5values.txt', file_extension: '.txt', description: '5 category values', ready: true },
      { object_name: 'test_10values.csv', file_extension: '.csv', description: 'CSV with 10 values', ready: true },
    ]
    const section = buildTestDataSection(files)
    expect(section).toContain('test_5values.txt')
    expect(section).toContain('test_10values.csv')
    expect(section).toContain('.txt')
    expect(section).toContain('.csv')
  })

  it('TC-6: returns empty string for empty files', () => {
    expect(buildTestDataSection([])).toBe('')
  })
})

describe('buildTestMatrixSection', () => {
  it('TC-7: generates test matrix with pending status', () => {
    const scenarios = [
      { id: 'scenario-01', title: 'Import 5 values via .txt', priority: 'P1' },
      { id: 'scenario-02', title: 'Import via CSV', priority: 'P2' },
    ]
    const section = buildTestMatrixSection(scenarios)
    expect(section).toContain('Import 5 values via .txt')
    expect(section).toContain('Import via CSV')
    expect(section).toContain('Pending')
    expect(section).toContain('P1')
    expect(section).toContain('P2')
  })

  it('TC-8: handles empty scenarios', () => {
    const section = buildTestMatrixSection([])
    expect(section).toContain('No test scenarios')
  })
})

describe('buildProgressDocument', () => {
  const scenarios = [
    { id: 'scenario-01', title: 'Basic import', priority: 'P1' },
  ]

  it('TC-9: type "none" — no objects or files sections', () => {
    const doc = buildProgressDocument({
      envInfo: ENV_INFO,
      issueKey: 'TEST-1',
      prerequisites: { standalone: [], platform: [] },
      scenarios,
      dependencyType: 'none',
    })
    expect(doc).toContain('TEST-1')
    expect(doc).toContain('Basic import')
    expect(doc).not.toContain('## 2. Test Objects')
    expect(doc).not.toContain('## 3. Test Data Files')
  })

  it('TC-10: type "files_only" — files section, no objects', () => {
    const doc = buildProgressDocument({
      envInfo: ENV_INFO,
      issueKey: 'TEST-2',
      prerequisites: {
        standalone: [{ object_name: 'test.txt', file_extension: '.txt', description: 'test', ready: true }],
        platform: [],
      },
      scenarios,
      dependencyType: 'files_only',
    })
    expect(doc).toContain('Test Data Files')
    expect(doc).toContain('test.txt')
    expect(doc).not.toContain('Test Objects')
  })

  it('TC-11: type "objects_only" — objects section at top, no files', () => {
    const doc = buildProgressDocument({
      envInfo: ENV_INFO,
      issueKey: 'TEST-3',
      prerequisites: {
        standalone: [],
        platform: [{ object_type: 'dashboard', object_name: 'QA-Dash', ready: false }],
      },
      scenarios,
      dependencyType: 'objects_only',
    })
    expect(doc).toContain('Test Objects')
    expect(doc).toContain('QA-Dash')
    expect(doc).not.toContain('Test Data Files')
    // Objects section should come before test matrix
    const objectsIdx = doc.indexOf('Test Objects')
    const matrixIdx = doc.indexOf('Test Execution Matrix')
    expect(objectsIdx).toBeLessThan(matrixIdx)
  })

  it('TC-12: type "files_and_objects" — both sections, objects first', () => {
    const doc = buildProgressDocument({
      envInfo: ENV_INFO,
      issueKey: 'TEST-4',
      prerequisites: {
        standalone: [{ object_name: 'data.txt', file_extension: '.txt', description: 'test', ready: true }],
        platform: [{ object_type: 'report', object_name: 'QA-Report', ready: false }],
      },
      scenarios,
      dependencyType: 'files_and_objects',
    })
    expect(doc).toContain('Test Objects')
    expect(doc).toContain('Test Data Files')
    expect(doc).toContain('QA-Report')
    expect(doc).toContain('data.txt')
    // Objects before files
    const objectsIdx = doc.indexOf('Test Objects')
    const filesIdx = doc.indexOf('Test Data Files')
    expect(objectsIdx).toBeLessThan(filesIdx)
  })
})

describe('updateTestResult', () => {
  const baseDoc = `# TEST-1 — Browser Test Progress Tracker

## Status: IN PROGRESS

## 4. Test Execution Matrix

| # | Test Case | Priority | Status | Result | Notes |
|---|-----------|----------|--------|--------|-------|
| 1 | Import 5 values | P1 | Pending | - | - |
| 2 | Import via CSV | P2 | Pending | - | - |
| 10 | Large file import | P3 | Pending | - | - |
`

  it('TC-13: updates correct row in matrix', () => {
    const updated = updateTestResult(baseDoc, 'scenario-01', { status: 'PASS', notes: 'All values imported' })
    expect(updated).toContain('| 1 | Import 5 values | P1 | Done | PASS | All values imported |')
    // Other rows unchanged
    expect(updated).toContain('| 2 | Import via CSV | P2 | Pending | - | - |')
  })

  it('TC-14: preserves other rows unchanged', () => {
    const updated = updateTestResult(baseDoc, 'scenario-02', { status: 'FAIL', notes: 'Timeout' })
    expect(updated).toContain('| 1 | Import 5 values | P1 | Pending | - | - |')
    expect(updated).toContain('| 2 | Import via CSV | P2 | Done | FAIL | Timeout |')
    expect(updated).toContain('| 10 | Large file import | P3 | Pending | - | - |')
  })

  it('TC-15: handles substring ID collision (scenario-1 vs scenario-10)', () => {
    const updated = updateTestResult(baseDoc, 'scenario-10', { status: 'SKIP', notes: 'Deferred' })
    // Row 10 updated, row 1 unchanged
    expect(updated).toContain('| 1 | Import 5 values | P1 | Pending | - | - |')
    expect(updated).toContain('| 10 | Large file import | P3 | Done | SKIP | Deferred |')
  })

  it('TC-16: returns original doc when scenario not found', () => {
    const updated = updateTestResult(baseDoc, 'scenario-99', { status: 'PASS', notes: '' })
    expect(updated).toBe(baseDoc)
  })
})
