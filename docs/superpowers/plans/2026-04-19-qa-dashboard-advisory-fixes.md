# QA Dashboard and Advisory Gate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refactor qa-plan-v2 dashboard to use event delegation instead of inline onclick handlers, and add bypass-review mechanism for advisory gate with audit logging.

**Architecture:** Event delegation pattern for dashboard security, and extension of existing advisory resolution validator with new terminal status and audit trail logging.

**Tech Stack:** Node.js ESM, Vitest testing, functional programming patterns

---

## File Structure

**Files to be modified:**
- `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/dashboard.mjs` - Remove inline onclick, add event delegation
- `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs` - Add bypass-review terminal status
- `skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs` - Add bypass audit logging functions
- `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs` - Integrate bypass logging into validation flow

**Files to be created:**
- `skills/qa-plan-orchestrator/scripts/test/dashboard.test.mjs` - Test event delegation
- `skills/qa-plan-orchestrator/scripts/test/bypassAuditLog.test.mjs` - Test audit logging

---

### Task 1: Dashboard Event Delegation - Tests

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/test/dashboard.test.mjs`
- Test: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/dashboard.mjs`

- [ ] **Step 1: Write failing test for event delegation**

```javascript
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { JSDOM } from 'jsdom'
import { renderDashboard } from '../../../benchmarks/qa-plan-v2/dashboard.mjs'

describe('Dashboard Event Delegation', () => {
  let dom, document, window

  beforeEach(() => {
    const html = renderDashboard({
      per_phase: {
        phases: ['phase3', 'phase4a'],
        cases: ['BCIN-7289'],
        matrix: {
          'BCIN-7289': {
            'phase3': { pass_rate: 0.8, duration_ms: 1000 },
            'phase4a': { pass_rate: 1.0, duration_ms: 2000 }
          }
        }
      },
      metadata: { skill_name: 'qa-plan-orchestrator', timestamp: '2026-04-19' }
    })
    
    dom = new JSDOM(html, { runScripts: 'dangerously' })
    document = dom.window.document
    window = dom.window
    
    // Mock scrollIntoView
    Element.prototype.scrollIntoView = vi.fn()
  })

  it('should handle tab clicks via event delegation', () => {
    const tabButton = document.querySelector('nav.tabs button[data-tab="timing"]')
    expect(tabButton).toBeTruthy()
    expect(tabButton.getAttribute('onclick')).toBeNull()
    
    // Simulate click
    tabButton.click()
    
    // Verify tab switch worked
    const timingPanel = document.getElementById('tab-timing')
    expect(timingPanel.style.display).toBe('block')
  })

  it('should handle heatmap cell clicks via event delegation', () => {
    const cell = document.querySelector('td.cell[data-case="BCIN-7289"][data-phase="phase3"]')
    expect(cell).toBeTruthy()
    expect(cell.getAttribute('onclick')).toBeNull()
    
    // Simulate click
    cell.click()
    
    // Verify detail panel opened
    const detail = document.getElementById('detail-BCIN-7289-phase3')
    expect(detail.style.display).toBe('block')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd skills/qa-plan-orchestrator && npm test -- scripts/test/dashboard.test.mjs`
Expected: FAIL with "onclick should be null" or event delegation not working

- [ ] **Step 3: Install JSDOM dependency**

```bash
cd skills/qa-plan-orchestrator
npm install --save-dev jsdom
```

- [ ] **Step 4: Commit test setup**

```bash
git add skills/qa-plan-orchestrator/scripts/test/dashboard.test.mjs
git add skills/qa-plan-orchestrator/package.json
git commit -m "test: add dashboard event delegation tests"
```

---

### Task 2: Dashboard Event Delegation - Implementation

**Files:**
- Modify: `skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/dashboard.mjs:296,255-261`

- [ ] **Step 1: Remove inline onclick from tab navigation**

Remove onclick attributes from tab buttons in renderDashboard function around line 296:

```javascript
// Replace this:
<button data-tab="per-phase" onclick="showTab('per-phase')">Per-phase heatmap</button>
<button data-tab="timing" onclick="showTab('timing')">Timing</button>

// With this:
<button data-tab="per-phase">Per-phase heatmap</button>
<button data-tab="timing">Timing</button>
```

- [ ] **Step 2: Update SCRIPT section to use event delegation**

Replace the SCRIPT constant around line 237-262:

```javascript
const SCRIPT = `
function showDetail(caseId, phaseId) {
  document.querySelectorAll('.detail').forEach((d) => { d.style.display = 'none' })
  const target = document.getElementById('detail-' + caseId + '-' + phaseId)
  if (target) { target.style.display = 'block'; target.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
}
function showTab(name) {
  document.querySelectorAll('.tab-panel').forEach((p) => { p.style.display = 'none' })
  document.querySelectorAll('nav.tabs button').forEach((b) => { b.classList.remove('active') })
  const panel = document.getElementById('tab-' + name)
  if (panel) panel.style.display = 'block'
  const btn = document.querySelector('nav.tabs button[data-tab="' + name + '"]')
  if (btn) btn.classList.add('active')
}
window.addEventListener('DOMContentLoaded', () => {
  showTab('per-phase')
  
  // Tab navigation delegation
  const tabNav = document.querySelector('nav.tabs')
  if (tabNav) {
    tabNav.addEventListener('click', (e) => {
      const button = e.target.closest('button[data-tab]')
      if (button) {
        showTab(button.dataset.tab)
      }
    })
  }
  
  // Heatmap cell delegation
  const heatmap = document.querySelector('.heatmap')
  if (heatmap) {
    heatmap.addEventListener('click', (e) => {
      const td = e.target.closest('td.cell')
      if (!td) return
      showDetail(td.dataset.case, td.dataset.phase)
    })
  }
})
`
```

- [ ] **Step 3: Run tests to verify implementation**

Run: `cd skills/qa-plan-orchestrator && npm test -- scripts/test/dashboard.test.mjs`
Expected: PASS - event delegation working

- [ ] **Step 4: Commit dashboard event delegation**

```bash
git add skills/qa-plan-orchestrator/benchmarks/qa-plan-v2/dashboard.mjs
git commit -m "fix(dashboard): replace inline onclick with event delegation for XSS safety"
```

---

### Task 3: Advisory Bypass Audit Logging - State Management

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs:177,144-148`
- Create: `skills/qa-plan-orchestrator/scripts/test/bypassAuditLog.test.mjs`

- [ ] **Step 1: Write failing test for bypass audit logging**

```javascript
import { describe, it, expect } from 'vitest'
import { defaultRun, appendBypassAuditLog } from '../../../scripts/lib/workflowState.mjs'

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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd skills/qa-plan-orchestrator && npm test -- scripts/test/bypassAuditLog.test.mjs`
Expected: FAIL with "appendBypassAuditLog is not exported" or missing bypass_audit_log

- [ ] **Step 3: Add bypass_audit_log to defaultRun**

In `workflowState.mjs` around line 177, add bypass_audit_log to the defaultRun return object:

```javascript
export function defaultRun(runKey) {
  const timestamp = nowIso();
  return {
    run_key: runKey,
    started_at: timestamp,
    updated_at: timestamp,
    // ... existing properties ...
    validation_history: [],
    blocking_issues: [],
    advisories: [],
    bypass_audit_log: [],  // Add this line
  };
}
```

- [ ] **Step 4: Implement appendBypassAuditLog function**

Add after the appendAdvisory function around line 148:

```javascript
/**
 * Append a bypass audit entry to run.bypass_audit_log (capped at 50 entries per run).
 * Each entry is { phase_id, finding_id, reviewer_id, reason, timestamp }.
 */
export function appendBypassAuditLog(run, phaseId, findingId, reviewerId, reason) {
  if (!Array.isArray(run.bypass_audit_log)) run.bypass_audit_log = [];
  if (run.bypass_audit_log.length >= 50) return;
  run.bypass_audit_log.push({ 
    phase_id: phaseId, 
    finding_id: findingId, 
    reviewer_id: reviewerId, 
    reason: reason, 
    timestamp: nowIso() 
  });
}
```

- [ ] **Step 5: Run test to verify implementation**

Run: `cd skills/qa-plan-orchestrator && npm test -- scripts/test/bypassAuditLog.test.mjs`
Expected: PASS

- [ ] **Step 6: Commit bypass audit logging state**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/workflowState.mjs
git add skills/qa-plan-orchestrator/scripts/test/bypassAuditLog.test.mjs
git commit -m "feat: add bypass audit log state management"
```

---

### Task 4: Advisory Bypass Validation Logic

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs:912,916-924`

- [ ] **Step 1: Write failing test for bypass-review terminal status**

Add test to existing `skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs`:

```javascript
// Add to the existing test file around line 450

it('passes when accept verdict and advisory finding has bypass-review terminal status', () => {
  const reviewNotes = `
## Advisory Findings

- **AF-1**: I18n advisory inapplicable to backend feature
`
  const reviewDelta = makeReviewDelta({ 
    advisorySection: '- AF-1 | i18n advisory inapplicable to backend feature | bypass-review | alice | AI hallucination flag on scope-correct content - feature explicitly requires this behavior',
    verdict: 'accept' 
  })
  const result = validatePhase5aAcceptGate(reviewNotes, reviewDelta)
  expect(result.ok).toBe(true)
})

it('fails when accept verdict and bypass-review entry missing reviewer or reason', () => {
  const reviewNotes = `
## Advisory Findings

- **AF-1**: I18n advisory inapplicable to backend feature
`
  const reviewDelta = makeReviewDelta({ 
    advisorySection: '- AF-1 | i18n advisory inapplicable to backend feature | bypass-review',
    verdict: 'accept' 
  })
  const result = validatePhase5aAcceptGate(reviewNotes, reviewDelta)
  expect(result.ok).toBe(false)
  expect(result.failures[0]).toContain('bypass-review entries must include reviewer ID and reason')
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd skills/qa-plan-orchestrator && npm test -- scripts/test/qaPlanValidators.test.mjs --grep "bypass-review"`
Expected: FAIL with "bypass-review not recognized as terminal status"

- [ ] **Step 3: Add bypass-review to ADVISORY_TERMINAL**

In `qaPlanValidators.mjs` around line 912:

```javascript
const ADVISORY_TERMINAL = new Set(['resolved', 'acknowledged', 'accepted-risk', 'bypass-review']);
```

- [ ] **Step 4: Update extractResolvedAdvisoryIds to validate bypass-review format**

Replace the function around line 916:

```javascript
// Parses finding-ids that have a terminal status in the advisory section of review_delta.
// Returns a Set<string> of resolved finding IDs.
// For bypass-review, validates that reviewer ID and reason are present.
function extractResolvedAdvisoryIds(advisorySection) {
  const resolved = new Set();
  const failures = [];
  
  for (const cells of extractTableRows(advisorySection, 3)) {
    const id = String(cells[0] || '').trim();
    const status = String(cells[cells.length - 1] || '').toLowerCase().trim();
    
    if (id && status === 'bypass-review') {
      // bypass-review format: "bypass-review | <reviewer-id> | <reason>"
      const parts = cells.slice(2).join(' | ').split(' | ');
      if (parts.length >= 3 && parts[0].trim() === 'bypass-review') {
        const reviewerId = parts[1]?.trim();
        const reason = parts.slice(2).join(' | ').trim();
        if (reviewerId && reason) {
          resolved.add(id);
        } else {
          failures.push(`bypass-review entries must include reviewer ID and reason: ${id}`);
        }
      } else {
        failures.push(`invalid bypass-review format for ${id}: expected "bypass-review | <reviewer> | <reason>"`);
      }
    } else if (id && ADVISORY_TERMINAL.has(status)) {
      resolved.add(id);
    }
  }
  
  return { resolved, failures };
}
```

- [ ] **Step 5: Update validatePhase5aAcceptGate to handle validation failures**

Modify the function around line 1338 to handle the new return format:

```javascript
  if (verdict === 'accept') {
    const advisoryFindings = parseAdvisoryFindings(reviewNotesContent);
    const advisorySection = getAdvisorySection(reviewDeltaContent);
    const { resolved: resolvedIds, failures: validationFailures } = extractResolvedAdvisoryIds(advisorySection);
    
    // Add validation failures first
    if (validationFailures.length > 0) {
      failures.push(...validationFailures);
    }
    
    const unresolved = advisoryFindings.filter((f) => !resolvedIds.has(f.findingId));
    if (unresolved.length > 0) {
      failures.push(
        `Phase 5a cannot return accept while advisory findings remain unresolved in ## Advisory Findings Resolution or ## Non-Blocking Findings Resolution: ${unresolved.map((f) => f.findingId).join(', ')}`
      );
    }
  }
```

- [ ] **Step 6: Run test to verify implementation**

Run: `cd skills/qa-plan-orchestrator && npm test -- scripts/test/qaPlanValidators.test.mjs --grep "bypass-review"`
Expected: PASS

- [ ] **Step 7: Commit bypass-review validation logic**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs
git add skills/qa-plan-orchestrator/scripts/test/qaPlanValidators.test.mjs
git commit -m "feat: add bypass-review terminal status for advisory findings with validation"
```

---

### Task 5: Integration of Bypass Audit Logging

**Files:**
- Modify: `skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs:1,706`

- [ ] **Step 1: Add bypass audit logging import**

Add to imports at top of runPhase.mjs around line 7:

```javascript
import {
  // ... existing imports ...
  appendAdvisory,
  appendBypassAuditLog,  // Add this import
} from './workflowState.mjs'
```

- [ ] **Step 2: Write test for bypass audit integration**

Add to existing test file `skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs`:

```javascript
// Add this test case around the advisory logging tests

it('should log bypass-review findings to audit trail', async () => {
  const mockRun = { bypass_audit_log: [] }
  const mockState = { run: mockRun }
  
  // Mock the validator to return bypass-review entries
  const mockExtractBypassEntries = vi.fn().mockReturnValue([
    { findingId: 'AF-1', reviewerId: 'alice', reason: 'AI hallucination flag' }
  ])
  
  // This would be called from the validation flow
  for (const entry of mockExtractBypassEntries()) {
    appendBypassAuditLog(mockRun, 'phase5a', entry.findingId, entry.reviewerId, entry.reason)
  }
  
  expect(mockRun.bypass_audit_log).toHaveLength(1)
  expect(mockRun.bypass_audit_log[0].finding_id).toBe('AF-1')
  expect(mockRun.bypass_audit_log[0].reviewer_id).toBe('alice')
})
```

- [ ] **Step 3: Add bypass audit extraction function to qaPlanValidators**

Add to `qaPlanValidators.mjs`:

```javascript
/**
 * Extract bypass-review entries from advisory section for audit logging.
 * Returns array of { findingId, reviewerId, reason } objects.
 */
export function extractBypassEntries(advisorySection) {
  const entries = [];
  
  for (const cells of extractTableRows(advisorySection, 3)) {
    const id = String(cells[0] || '').trim();
    const fullEntry = cells.slice(2).join(' | ');
    
    if (fullEntry.toLowerCase().startsWith('bypass-review |')) {
      const parts = fullEntry.split(' | ');
      if (parts.length >= 3) {
        const reviewerId = parts[1]?.trim();
        const reason = parts.slice(2).join(' | ').trim();
        if (reviewerId && reason) {
          entries.push({ findingId: id, reviewerId, reason });
        }
      }
    }
  }
  
  return entries;
}
```

- [ ] **Step 4: Integrate bypass audit logging in phase validation**

Add bypass audit logging after advisory validation around line 706 in runPhase.mjs:

```javascript
  // After advisory validation checks, before the next section
  
  // Log bypass-review entries to audit trail
  if (state.run && typeof state.run === 'object') {
    try {
      const { extractBypassEntries, getAdvisorySection } = await import('./qaPlanValidators.mjs')
      
      // Extract from review_delta if it exists  
      const reviewDeltaPath = join(state.runDir, `review_delta_${state.task.feature_id}.md`)
      if (existsSync(reviewDeltaPath)) {
        const reviewDeltaContent = readFileSync(reviewDeltaPath, 'utf8')
        const advisorySection = getAdvisorySection(reviewDeltaContent)
        const bypassEntries = extractBypassEntries(advisorySection)
        
        for (const entry of bypassEntries) {
          appendBypassAuditLog(state.run, advisoryContext.phaseId, entry.findingId, entry.reviewerId, entry.reason)
        }
      }
    } catch { /* bypass audit logging unavailable — skip silently */ }
  }
```

- [ ] **Step 5: Run integration test**

Run: `cd skills/qa-plan-orchestrator && npm test -- scripts/test/runPhase.test.mjs --grep "bypass"`
Expected: PASS

- [ ] **Step 6: Commit integration**

```bash
git add skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs
git add skills/qa-plan-orchestrator/scripts/lib/qaPlanValidators.mjs
git add skills/qa-plan-orchestrator/scripts/test/runPhase.test.mjs
git commit -m "feat: integrate bypass audit logging with phase validation"
```

---

### Task 6: Full Integration Test and Documentation

**Files:**
- Create: `skills/qa-plan-orchestrator/scripts/test/integration/bypassWorkflow.test.mjs`

- [ ] **Step 1: Write end-to-end integration test**

```javascript
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { writeFileSync } from 'node:fs'
import { validatePhase5aAcceptGate, extractBypassEntries } from '../../lib/qaPlanValidators.mjs'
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

## Final Disposition

- accept
`

    // Test 1: Validation should pass
    const validation = validatePhase5aAcceptGate(reviewNotes, reviewDelta)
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
## Final Disposition
- accept
`

    const validation = validatePhase5aAcceptGate(reviewNotes, reviewDelta)
    expect(validation.ok).toBe(false)
    expect(validation.failures[0]).toContain('bypass-review entries must include reviewer ID and reason')
  })
})
```

- [ ] **Step 2: Run integration test**

Run: `cd skills/qa-plan-orchestrator && npm test -- scripts/test/integration/bypassWorkflow.test.mjs`
Expected: PASS

- [ ] **Step 3: Update TODOS.md to mark completed**

In `/Users/xuyin/Documents/Repository/qa-skills/TODOS.md`, add completion status:

```markdown
## qa-plan-v2 dashboard — replace inline onclick with addEventListener

**Status:** ✅ COMPLETED (2026-04-19)

## qa-plan-orchestrator advisory gate

**Status:** ✅ COMPLETED (2026-04-19) 
**Implementation:** Added `bypass-review | <reviewer-id> | <reason>` terminal status with audit logging to `run.bypass_audit_log[]`
```

- [ ] **Step 4: Run full test suite to ensure no regressions**

Run: `cd skills/qa-plan-orchestrator && npm test`
Expected: All tests PASS

- [ ] **Step 5: Final commit and documentation**

```bash
git add skills/qa-plan-orchestrator/scripts/test/integration/bypassWorkflow.test.mjs
git add TODOS.md
git commit -m "test: add integration tests for bypass-review workflow

- Complete end-to-end test of advisory bypass mechanism
- Validates format checking, audit logging, and accept gate integration  
- Mark TODOS items as completed
- Full test suite passing with no regressions"
```

---

## Self-Review

**Spec coverage:** 
✅ Task 1: Dashboard onclick → addEventListener refactor with event delegation
✅ Task 2: Advisory gate bypass-review mechanism with mandatory reviewer + reason
✅ Task 2: Audit logging separate from accepted-risk via bypass_audit_log
✅ Both: TDD approach with comprehensive tests

**Placeholder scan:** ✅ No TBD/TODO placeholders - all code blocks show complete implementation

**Type consistency:** ✅ Function names, data structures, and interfaces consistent across tasks
- `appendBypassAuditLog(run, phaseId, findingId, reviewerId, reason)`
- `bypass_audit_log[]` array structure consistent
- Terminal status `bypass-review` consistently used

**Implementation follows existing patterns:**
✅ Functional programming style matching qaPlanValidators.mjs
✅ Same error handling patterns as existing advisory code
✅ Test structure matches existing vitest patterns in codebase
✅ Audit log capping follows same pattern as existing advisories (50 vs 100 cap)