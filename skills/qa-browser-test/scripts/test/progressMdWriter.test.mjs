import { describe, it, expect } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  updateStandaloneFileStatus,
  updateStrategyObjectStatus,
  updateScenarioStatus,
  updatePrereqStatus,
  updateObjectStatus,
  updateScenarioStatusInFile,
} from '../lib/progressMdWriter.mjs'

// Fixture: a representative test_progress.md produced by the qa-test-planner
const FIXTURE_MD = `# Test Progress — BCED-4945

## Status Summary
- Total: 2
- Completed: 0
- Failed: 0
- Pending: 2

## Prerequisites (from objects_to_create.json)

### Standalone Files
| Name | Path | Created |
| --- | --- | --- |
| test_prompt_3col.csv | test-data/test_prompt_3col.csv | ⏳ |
| monthly_data.xlsx | test-data/monthly_data.xlsx | ⏳ |

### Strategy Objects
| Name | Type | Env | Created |
| --- | --- | --- | --- |
| QA-AttrQual-Category-Dashboard | dashboard | (pending) | ⏳ |

## Scenarios

### scenario-01 — Admin configures schedule (P1)
**Status:** ⏳ Pending
**Uses:** test_prompt_3col.csv, QA-AttrQual-Category-Dashboard

**Steps:**
1. [ ] Navigate to Library

**Expected:** Dashboard loads
**Notes:** (populated during execution)

### scenario-02 — Error on invalid input (P2)
**Status:** ⏳ Pending
**Uses:** monthly_data.xlsx

**Steps:**
1. [ ] Upload monthly_data.xlsx

**Expected:** Error shown
**Notes:** (populated during execution)
`

describe('progressMdWriter — pure functions', () => {
  describe('updateStandaloneFileStatus', () => {
    it('changes ⏳ to ✅ for the named file', () => {
      const updated = updateStandaloneFileStatus(FIXTURE_MD, 'test_prompt_3col.csv')
      // The named file row should now show ✅
      expect(updated).toContain('| test_prompt_3col.csv | test-data/test_prompt_3col.csv | ✅ |')
      // The other file should remain ⏳
      expect(updated).toContain('| monthly_data.xlsx | test-data/monthly_data.xlsx | ⏳ |')
    })

    it('does not change other files', () => {
      const updated = updateStandaloneFileStatus(FIXTURE_MD, 'test_prompt_3col.csv')
      expect(updated).toContain('monthly_data.xlsx | ⏳ |')
    })

    it('returns original when file name not found', () => {
      const updated = updateStandaloneFileStatus(FIXTURE_MD, 'nonexistent.csv')
      expect(updated).toBe(FIXTURE_MD)
    })

    it('is idempotent (calling twice gives same result)', () => {
      const once = updateStandaloneFileStatus(FIXTURE_MD, 'test_prompt_3col.csv')
      const twice = updateStandaloneFileStatus(once, 'test_prompt_3col.csv')
      // After first call, ⏳ is gone so second call can't match — result stays same
      expect(once).toContain('✅')
      expect(twice).toBe(once)
    })
  })

  describe('updateStrategyObjectStatus', () => {
    it('changes ⏳ to ✅ for the named strategy object', () => {
      const updated = updateStrategyObjectStatus(FIXTURE_MD, 'QA-AttrQual-Category-Dashboard')
      expect(updated).toContain('| QA-AttrQual-Category-Dashboard | dashboard | (pending) | ✅ |')
    })

    it('returns original when object name not found', () => {
      const updated = updateStrategyObjectStatus(FIXTURE_MD, 'NonExistent-Dashboard')
      expect(updated).toBe(FIXTURE_MD)
    })
  })

  describe('updateScenarioStatus', () => {
    it('updates the Status line for scenario-01', () => {
      const updated = updateScenarioStatus(FIXTURE_MD, 'scenario-01', '✅ Pass')
      // The status line for scenario-01 should be updated
      const lines = updated.split('\n')
      const scenarioLine = lines.findIndex(l => l.includes('### scenario-01'))
      const statusLine = lines[scenarioLine + 1]
      expect(statusLine).toBe('**Status:** ✅ Pass')
    })

    it('updates scenario-02 independently from scenario-01', () => {
      const updated = updateScenarioStatus(FIXTURE_MD, 'scenario-02', '❌ Fail')
      expect(updated).toContain('**Status:** ❌ Fail')
      // scenario-01 should remain unchanged
      const lines = updated.split('\n')
      const scenario01Idx = lines.findIndex(l => l.includes('### scenario-01'))
      expect(lines[scenario01Idx + 1]).toBe('**Status:** ⏳ Pending')
    })

    it('returns original when scenario ID not found', () => {
      const updated = updateScenarioStatus(FIXTURE_MD, 'scenario-99', '✅ Pass')
      expect(updated).toBe(FIXTURE_MD)
    })
  })
})

describe('progressMdWriter — I/O functions', () => {
  describe('updatePrereqStatus (I/O)', () => {
    it('updates standalone file status in file on disk', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'progress-md-writer-test-'))
      try {
        const mdPath = join(dir, 'test_progress.md')
        writeFileSync(mdPath, FIXTURE_MD)

        await updatePrereqStatus(mdPath, 'test_prompt_3col.csv')

        const content = readFileSync(mdPath, 'utf8')
        expect(content).toContain('| test_prompt_3col.csv | test-data/test_prompt_3col.csv | ✅ |')
        expect(content).toContain('| monthly_data.xlsx | test-data/monthly_data.xlsx | ⏳ |')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
  })

  describe('updateObjectStatus (I/O)', () => {
    it('updates strategy object status in file on disk', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'progress-md-writer-test-'))
      try {
        const mdPath = join(dir, 'test_progress.md')
        writeFileSync(mdPath, FIXTURE_MD)

        await updateObjectStatus(mdPath, 'QA-AttrQual-Category-Dashboard')

        const content = readFileSync(mdPath, 'utf8')
        expect(content).toContain('| QA-AttrQual-Category-Dashboard | dashboard | (pending) | ✅ |')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
  })

  describe('updateScenarioStatusInFile (I/O)', () => {
    it('updates scenario status in file on disk', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'progress-md-writer-test-'))
      try {
        const mdPath = join(dir, 'test_progress.md')
        writeFileSync(mdPath, FIXTURE_MD)

        await updateScenarioStatusInFile(mdPath, 'scenario-01', '✅ Pass')

        const content = readFileSync(mdPath, 'utf8')
        expect(content).toContain('**Status:** ✅ Pass')
        // scenario-02 unchanged
        expect(content).toContain('### scenario-02')
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    })
  })
})
