import { describe, it, expect } from 'vitest'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  buildProgressRow,
  buildProgressTable,
  buildDetailSection,
  initProgressFile,
  updateProgressFile,
  formatPrerequisiteProgressSection,
} from '../../lib/progress-tracking/progressTracker.mjs'

const PASS_RESULT = {
  id: 'scenario-01',
  title: 'Admin configures schedule',
  priority: 'P1',
  status: 'pass',
  stepsPassed: 7,
  stepsTotal: 7,
  notes: 'All steps completed successfully',
}

const BLOCKED_RESULT = {
  id: 'scenario-03',
  title: 'Desktop overlay test',
  priority: 'P2',
  status: 'blocked',
  stepsPassed: 2,
  stepsTotal: 5,
  notes: 'Desktop-only UI not available in headless',
  steps: [
    { action: 'Login', result: 'pass', observation: 'Logged in' },
    { action: 'Navigate', result: 'pass', observation: 'Page loaded' },
    { action: 'Open overlay', result: 'blocked', observation: 'Element not found' },
  ],
}

const FAIL_RESULT = {
  id: 'scenario-02',
  title: 'Banner hides after end',
  priority: 'P1',
  status: 'fail',
  stepsPassed: 3,
  stepsTotal: 4,
  notes: 'Banner persisted after schedule end',
}

const ERROR_RESULT = {
  id: 'scenario-04',
  title: 'Timeout scenario',
  priority: 'P3',
  status: 'error',
  stepsPassed: 0,
  stepsTotal: 3,
  notes: 'Subagent timed out after 10 minutes',
}

const ENV_INFO = {
  url: 'https://test.example.com/Library/',
  user: 'testuser',
  date: '2026-04-13',
}

describe('progressTracker', () => {
  describe('buildProgressRow', () => {
    it('builds a table row for PASS', () => {
      const row = buildProgressRow(PASS_RESULT)
      expect(row).toContain('| 1 |')
      expect(row).toContain('Admin configures schedule')
      expect(row).toContain('P1')
      expect(row).toContain('PASS')
    })

    it('builds a table row for BLOCKED', () => {
      const row = buildProgressRow(BLOCKED_RESULT)
      expect(row).toContain('BLOCKED')
      expect(row).toContain('Desktop-only')
    })

    it('builds a table row for FAIL', () => {
      const row = buildProgressRow(FAIL_RESULT)
      expect(row).toContain('FAIL')
    })

    it('builds a table row for ERROR', () => {
      const row = buildProgressRow(ERROR_RESULT)
      expect(row).toContain('ERROR')
    })
  })

  describe('buildProgressTable', () => {
    it('builds a full markdown table with header', () => {
      const rows = [buildProgressRow(PASS_RESULT), buildProgressRow(FAIL_RESULT)]
      const table = buildProgressTable(rows)
      expect(table).toContain('| # | Test Case | Priority | Status | Result | Notes |')
      expect(table).toContain('|---|-----------|----------|--------|--------|-------|')
      expect(table).toContain('Admin configures schedule')
    })
  })

  describe('buildDetailSection', () => {
    it('builds a detailed section for a scenario with steps', () => {
      const section = buildDetailSection(BLOCKED_RESULT)
      expect(section).toContain('### Test 3: Desktop overlay test (P2)')
      expect(section).toContain('**Status:** BLOCKED')
      expect(section).toContain('**Steps Taken:**')
      expect(section).toContain('Login')
      expect(section).toContain('**Result:** BLOCKED')
    })

    it('builds a section without steps array', () => {
      const section = buildDetailSection(PASS_RESULT)
      expect(section).toContain('### Test 1:')
      expect(section).toContain('**Result:** PASS')
    })
  })

  describe('initProgressFile (I/O)', () => {
    it('creates a progress file with header', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'progress-test-'))
      try {
        const filePath = join(dir, 'test_progress.md')
        await initProgressFile(filePath, ENV_INFO)
        const content = readFileSync(filePath, 'utf8')
        expect(content).toContain('## Environment')
        expect(content).toContain('https://test.example.com/Library/')
        expect(content).toContain('## Test Execution Log')
        expect(content).toContain('| # | Test Case |')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
  })

  describe('updateProgressFile (I/O)', () => {
    it('appends a result row and detail section', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'progress-test-'))
      try {
        const filePath = join(dir, 'test_progress.md')
        await initProgressFile(filePath, ENV_INFO)
        await updateProgressFile(filePath, PASS_RESULT)
        const content = readFileSync(filePath, 'utf8')
        expect(content).toContain('PASS')
        expect(content).toContain('Admin configures schedule')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
  })

  describe('formatPrerequisiteProgressSection', () => {
    it('formats inventory as markdown with tables', () => {
      const inventory = {
        standalone: [
          { object_name: 'test_5values.txt', file_extension: '.txt', ready: true },
          { object_name: 'test_10000values.xlsx', file_extension: '.xlsx', ready: false },
        ],
        platform: [
          { object_name: 'Dashboard-1', object_type: 'dashboard', ready: true },
        ],
        summary: { total: 3, ready: 2, pending: 1 },
      }
      const section = formatPrerequisiteProgressSection(inventory)
      expect(section).toContain('## Test Prerequisites')
      expect(section).toContain('test_5values.txt')
      expect(section).toContain('test_10000values.xlsx')
      expect(section).toContain('Dashboard-1')
      expect(section).toContain('Ready')
      expect(section).toContain('Pending')
    })

    it('returns empty string for null inventory', () => {
      expect(formatPrerequisiteProgressSection(null)).toBe('')
    })

    it('returns empty string for zero-total inventory', () => {
      const inventory = { standalone: [], platform: [], summary: { total: 0, ready: 0, pending: 0 } }
      expect(formatPrerequisiteProgressSection(inventory)).toBe('')
    })
  })

  describe('initProgressFile with prerequisites (I/O)', () => {
    it('includes prerequisite section when inventory provided', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'progress-test-'))
      try {
        const filePath = join(dir, 'test_progress.md')
        const inventory = {
          standalone: [{ object_name: 'test.txt', file_extension: '.txt', ready: true }],
          platform: [],
          summary: { total: 1, ready: 1, pending: 0 },
        }
        await initProgressFile(filePath, ENV_INFO, inventory)
        const content = readFileSync(filePath, 'utf8')
        expect(content).toContain('## Test Prerequisites')
        expect(content).toContain('test.txt')
        expect(content).toContain('## Test Execution Log')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('backward compat: works without inventory param', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'progress-test-'))
      try {
        const filePath = join(dir, 'test_progress.md')
        await initProgressFile(filePath, ENV_INFO)
        const content = readFileSync(filePath, 'utf8')
        expect(content).toContain('## Environment')
        expect(content).not.toContain('## Test Prerequisites')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
  })

  describe('initProgressFile with BCED-4945 format (options object)', () => {
    it('uses BCED-4945 format when dependencyType is provided', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'progress-test-'))
      try {
        const filePath = join(dir, 'test_progress.md')
        await initProgressFile(filePath, {
          envInfo: { url: 'https://test.example.com/Library/', user: 'mstr1', project: 'Tutorial' },
          issueKey: 'BCIN-9999',
          dependencyType: 'files_only',
          prerequisites: {
            standalone: [{ object_name: 'test_5values.txt', file_extension: '.txt', ready: true }],
            platform: [],
          },
          scenarios: [
            { id: 'scenario-01', title: 'Login test', priority: 'P1' },
            { id: 'scenario-02', title: 'Import test', priority: 'P2' },
          ],
        })
        const content = readFileSync(filePath, 'utf8')
        expect(content).toContain('BCIN-9999')
        expect(content).toContain('## 1. Test Environment')
        expect(content).toContain('## 3. Test Data Files')
        expect(content).toContain('test_5values.txt')
        expect(content).toContain('## 4. Test Execution Matrix')
        expect(content).toContain('Login test')
        expect(content).toContain('Import test')
        expect(content).not.toContain('## 2. Test Objects')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('includes objects section when dependencyType is objects_only', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'progress-test-'))
      try {
        const filePath = join(dir, 'test_progress.md')
        await initProgressFile(filePath, {
          envInfo: { url: 'https://test.example.com/', user: 'admin' },
          issueKey: 'BCED-4945',
          dependencyType: 'objects_only',
          prerequisites: {
            standalone: [],
            platform: [{ object_name: 'Dashboard-1', object_type: 'dashboard', ready: false, save_location: 'Shared/QA' }],
          },
          scenarios: [{ id: 'scenario-01', title: 'Dashboard test', priority: 'P1' }],
        })
        const content = readFileSync(filePath, 'utf8')
        expect(content).toContain('## 2. Test Objects')
        expect(content).toContain('Dashboard-1')
        expect(content).not.toContain('## 3. Test Data Files')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('includes both objects and files when dependencyType is files_and_objects', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'progress-test-'))
      try {
        const filePath = join(dir, 'test_progress.md')
        await initProgressFile(filePath, {
          envInfo: { url: 'https://test.example.com/', user: 'admin' },
          issueKey: 'BCIN-1234',
          dependencyType: 'files_and_objects',
          prerequisites: {
            standalone: [{ object_name: 'data.csv', file_extension: '.csv', ready: true }],
            platform: [{ object_name: 'Report-1', object_type: 'report', ready: true, save_location: 'Shared/QA' }],
          },
          scenarios: [],
        })
        const content = readFileSync(filePath, 'utf8')
        expect(content).toContain('## 2. Test Objects')
        expect(content).toContain('Report-1')
        expect(content).toContain('## 3. Test Data Files')
        expect(content).toContain('data.csv')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('skips objects and files sections when dependencyType is none', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'progress-test-'))
      try {
        const filePath = join(dir, 'test_progress.md')
        await initProgressFile(filePath, {
          envInfo: { url: 'https://test.example.com/', user: 'admin' },
          issueKey: 'BCIN-5555',
          dependencyType: 'none',
          prerequisites: { standalone: [], platform: [] },
          scenarios: [{ id: 'scenario-01', title: 'Basic test', priority: 'P1' }],
        })
        const content = readFileSync(filePath, 'utf8')
        expect(content).toContain('BCIN-5555')
        expect(content).toContain('## 4. Test Execution Matrix')
        expect(content).not.toContain('## 2. Test Objects')
        expect(content).not.toContain('## 3. Test Data Files')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
  })

  describe('updateProgressFile with BCED-4945 format', () => {
    it('updates the matrix row in place (no duplicate rows) for BCED-4945 format', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'progress-test-'))
      try {
        const filePath = join(dir, 'test_progress.md')
        await initProgressFile(filePath, {
          envInfo: { url: 'https://test.example.com/', user: 'admin' },
          issueKey: 'BCIN-9999',
          dependencyType: 'none',
          prerequisites: { standalone: [], platform: [] },
          scenarios: [
            { id: 'scenario-01', title: 'Login test', priority: 'P1' },
            { id: 'scenario-02', title: 'Import test', priority: 'P2' },
          ],
        })

        await updateProgressFile(filePath, {
          id: 'scenario-01',
          title: 'Login test',
          priority: 'P1',
          status: 'pass',
          notes: 'All steps completed',
        })

        const content = readFileSync(filePath, 'utf8')
        // Should contain only 2 rows total (not 3) — updated in place, not appended
        const rowMatches = content.match(/^\| \d+ \| /gm) || []
        expect(rowMatches).toHaveLength(2)
        // The updated row should show Done + pass
        expect(content).toMatch(/\| 1 \| Login test \| P1 \| Done \| pass \|/)
        // The untouched row should still show Pending
        expect(content).toMatch(/\| 2 \| Import test \| P2 \| Pending \| - \| - \|/)
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })

    it('updates multiple rows independently in BCED-4945 format', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'progress-test-'))
      try {
        const filePath = join(dir, 'test_progress.md')
        await initProgressFile(filePath, {
          envInfo: { url: 'https://test.example.com/', user: 'admin' },
          issueKey: 'BCIN-8888',
          dependencyType: 'none',
          prerequisites: { standalone: [], platform: [] },
          scenarios: [
            { id: 'scenario-01', title: 'Test A', priority: 'P1' },
            { id: 'scenario-02', title: 'Test B', priority: 'P2' },
          ],
        })

        await updateProgressFile(filePath, { id: 'scenario-01', title: 'Test A', priority: 'P1', status: 'pass', notes: 'OK' })
        await updateProgressFile(filePath, { id: 'scenario-02', title: 'Test B', priority: 'P2', status: 'fail', notes: 'Broke' })

        const content = readFileSync(filePath, 'utf8')
        const rowMatches = content.match(/^\| \d+ \| /gm) || []
        expect(rowMatches).toHaveLength(2)
        expect(content).toMatch(/\| 1 \| Test A \| P1 \| Done \| pass \| OK \|/)
        expect(content).toMatch(/\| 2 \| Test B \| P2 \| Done \| fail \| Broke \|/)
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
  })
})
