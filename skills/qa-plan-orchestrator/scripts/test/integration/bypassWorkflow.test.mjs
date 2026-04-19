import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { writeFileSync } from 'node:fs'
import { validatePhase5aAcceptanceGate, extractBypassEntries } from '../../lib/qaPlanValidators.mjs'
import { defaultRun, appendBypassAuditLog } from '../../lib/workflowState.mjs'

describe('Bypass Workflow Integration', () => {
  let tempDir

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'qa-bypass-test-'))
  })

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true })
  })

  it('should handle complete bypass-review workflow', () => {
    // Setup: review notes with advisory finding
    const reviewNotes = `
# Review Notes BCIN-7289

## Advisory Findings

- **AF-1**: I18n localization advisory flagged but feature is backend-only with no user-facing strings
- **AF-2**: Coverage gap in error scenario that is unreachable in production
`

    // Setup: review delta with bypass-review resolution
    const reviewDelta = `
# Review Delta BCIN-7289

## Advisory Findings Resolution

- AF-1 | i18n advisory inapplicable | bypass-review | alice | Feature is backend-only, no internationalization needed
- AF-2 | coverage advisory | accepted-risk | low-priority error path

## Verdict After Refactor

- accept
`

    // Test 1: Validation should pass
    const validation = validatePhase5aAcceptanceGate(reviewNotes, reviewDelta)
    expect(validation.ok).toBe(true)
    expect(validation.failures).toHaveLength(0)

    // Test 2: Bypass entries extraction
    const advisorySection = `
- AF-1 | i18n advisory inapplicable | bypass-review | alice | Feature is backend-only, no internationalization needed
- AF-2 | coverage advisory | accepted-risk | low-priority error path
`
    const bypassEntries = extractBypassEntries(advisorySection)
    expect(bypassEntries).toHaveLength(1)
    expect(bypassEntries[0]).toEqual({
      findingId: 'AF-1',
      reviewerId: 'alice',
      reason: 'Feature is backend-only, no internationalization needed'
    })

    // Test 3: Audit logging
    const run = defaultRun('BCIN-7289-test')
    appendBypassAuditLog(run, 'phase5a', bypassEntries[0].findingId, bypassEntries[0].reviewerId, bypassEntries[0].reason)

    expect(run.bypass_audit_log).toHaveLength(1)
    const auditEntry = run.bypass_audit_log[0]
    expect(auditEntry.finding_id).toBe('AF-1')
    expect(auditEntry.phase_id).toBe('phase5a')
    expect(auditEntry.reviewer_id).toBe('alice')
    expect(auditEntry.reason).toBe('Feature is backend-only, no internationalization needed')
    expect(auditEntry.timestamp).toBeTruthy()
  })

  it('should reject invalid bypass-review formats', () => {
    const reviewNotes = `
## Advisory Findings
- **AF-1**: Test finding
`

    const reviewDelta = `
## Advisory Findings Resolution
- AF-1 | test | bypass-review | alice

## Verdict After Refactor
- accept
`

    const validation = validatePhase5aAcceptanceGate(reviewNotes, reviewDelta)
    expect(validation.ok).toBe(false)
    expect(validation.failures[0]).toContain('bypass-review entries must include reviewer ID and reason')
  })
})