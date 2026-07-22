import { describe, it, expect } from 'vitest'
import { defaultRun, appendBypassAuditLog } from '../../lib/workflowState/workflowStateDefaults.mjs'

describe('Bypass Audit Log', () => {
  it('should initialize bypass_audit_log as empty array', () => {
    const run = defaultRun('test-run-123')
    expect(run.bypass_audit_log).toEqual([])
  })

  it('should append bypass audit entries with full metadata', () => {
    const run = defaultRun('test-run-123')

    appendBypassAuditLog(run, 'phase5a', 'AF-1', 'alice', 'AI hallucination flag on scope-correct content')

    expect(run.bypass_audit_log).toHaveLength(1)
    const entry = run.bypass_audit_log[0]
    expect(entry.finding_id).toBe('AF-1')
    expect(entry.phase_id).toBe('phase5a')
    expect(entry.reviewer_id).toBe('alice')
    expect(entry.reason).toBe('AI hallucination flag on scope-correct content')
    expect(entry.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
  })

  it('should cap bypass audit log at 50 entries', () => {
    const run = defaultRun('test-run-123')

    // Add 55 entries
    for (let i = 0; i < 55; i++) {
      appendBypassAuditLog(run, 'phase5a', `AF-${i}`, 'alice', `reason ${i}`)
    }

    expect(run.bypass_audit_log).toHaveLength(50)
    expect(run.bypass_audit_log[49].finding_id).toBe('AF-49')
  })
})