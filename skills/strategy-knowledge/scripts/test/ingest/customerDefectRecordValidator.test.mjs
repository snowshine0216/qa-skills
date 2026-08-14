import { describe, expect, it } from 'vitest'
import { validateClosedDefectRecord } from '../../../../customer-defect-triage/scripts/lib/closed-record.mjs'
import { humanRootCause } from '../../../../customer-defect-triage/scripts/test/knowledge/readinessFixtures.mjs'
import { validateCustomerDefectRecord } from '../../lib/ingest/customerDefectRecordValidator.mjs'

const secretRecord = () => ({
  ...humanRootCause(),
  lessons: {
    ...humanRootCause().lessons,
    rootCause: [{
      evidenceId: 'comment-1',
      excerpt: 'password: CustomerPass123',
      authorKind: 'human',
      environment: 'customer',
      sourceKind: 'jira_comment',
    }],
  },
})

describe('validateCustomerDefectRecord', () => {
  it('accepts a schema-valid sanitized closed defect record', () => {
    const record = humanRootCause()
    const result = validateCustomerDefectRecord(record)
    expect(validateClosedDefectRecord(record).ok).toBe(true)
    expect(result.ok).toBe(true)
    expect(result.errors).toEqual([])
    expect(result.sanitized).toEqual(record)
  })

  it('refuses a non-object document', () => {
    for (const document of [null, 'text', 42, ['x']]) {
      const result = validateCustomerDefectRecord(document)
      expect(result.ok).toBe(false)
      expect(result.sanitized).toBeNull()
    }
  })

  it('refuses an invalid schema before any copy', () => {
    const result = validateCustomerDefectRecord({ issueKey: 'BCDA-10880' })
    expect(result.ok).toBe(false)
    expect(result.sanitized).toBeNull()
    expect(result.errors.length).toBeGreaterThan(0)
  })

  it('refuses a secret-bearing record even when the shape is otherwise closed', () => {
    const record = secretRecord()
    const result = validateCustomerDefectRecord(record)
    expect(validateClosedDefectRecord(record).ok).toBe(false)
    expect(result.ok).toBe(false)
    expect(result.sanitized).toBeNull()
    expect(result.errors).toEqual(expect.arrayContaining(['secret-scan-failed']))
  })
})
