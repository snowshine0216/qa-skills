import { describe, it, expect, vi } from 'vitest'
import {
  buildCoverageLedgerArtifacts,
  collectRequiredAnalogRowIds,
  collectUnresolvedBlockingAnalogRowIds,
  extractAnalogGateCandidates,
} from '../../lib/coveragePreservation/coverageLedger.mjs'

// ─────────────────────────────────────────────────────────────────────────────
// extractAnalogGateCandidates — Gap #1
// ─────────────────────────────────────────────────────────────────────────────

describe('extractAnalogGateCandidates — basic parsing', () => {
  it('parses the live Linked Key Inventory table shape used by the Jira artifact', () => {
    const content = `## Linked Key Inventory

| relation | key | type | status | summary |
| --- | --- | --- | --- | --- |
| child | BCIN-7815 | Story | Done | Implement snapshot subscriptions |
| linked_internal_defect | BCIN-9138 | Defect | Open | Snapshot delivery duplicates |
| linked_customer_defect | BCIN-9165 | Bug | In Progress | History entry missing |
| linked_internal_defect | DOC-832 | Defect | Done | Closed documentation issue |
`

    expect(extractAnalogGateCandidates(content)).toEqual([
      expect.objectContaining({ knowledge_pack_row_id: 'BCIN-9138', title: 'Snapshot delivery duplicates' }),
      expect.objectContaining({ knowledge_pack_row_id: 'BCIN-9165', title: 'History entry missing' }),
    ])
  })

  it('returns open "To Do" defects from the Open Defects section', () => {
    const content = `# Jira Related Issues: FEAT-1

## Open Defects (To Do Status)

### FEAT-100 — Loading loops forever (To Do, Jane Smith)
**Description**: Loader never stops.

### FEAT-101 — Button label not translated (To Do, Bob Jones)
**Description**: i18n regression.

## Done Defects

### FEAT-102 — Old bug fixed (Done, Alice)
**Description**: Fixed.
`
    const candidates = extractAnalogGateCandidates(content)
    expect(candidates).toHaveLength(2)
    const ids = candidates.map((c) => c.knowledge_pack_row_id)
    expect(ids).toContain('FEAT-100')
    expect(ids).toContain('FEAT-101')
    expect(ids).not.toContain('FEAT-102')
  })

  it('marks every open defect with required_gate: true', () => {
    const content = `## Open Defects (To Do Status)
### FEAT-200 — Something broken (To Do, Dev)
`
    const candidates = extractAnalogGateCandidates(content)
    expect(candidates.every((c) => c.required_gate === true)).toBe(true)
  })

  it('marks every open defect with row_type: "analog_gate"', () => {
    const content = `## Open Defects (To Do Status)
### FEAT-200 — Something broken (To Do, Dev)
`
    const candidates = extractAnalogGateCandidates(content)
    expect(candidates.every((c) => c.row_type === 'analog_gate')).toBe(true)
  })

  it('marks every open defect with status: "unmapped"', () => {
    const content = `## Open Defects (To Do Status)
### FEAT-200 — Something broken (To Do, Dev)
`
    const candidates = extractAnalogGateCandidates(content)
    expect(candidates.every((c) => c.status === 'unmapped')).toBe(true)
  })

  it('returns "In Progress" defects from the Open Defects section', () => {
    const content = `## Open Defects
### FEAT-400 — Spinner stuck on slow network (In Progress, Dev)
`
    const candidates = extractAnalogGateCandidates(content)
    expect(candidates).toHaveLength(1)
    expect(candidates[0].knowledge_pack_row_id).toBe('FEAT-400')
    expect(candidates[0].required_gate).toBe(true)
  })

  it('returns "Reopened" defects from the Open Defects section', () => {
    const content = `## Open Defects
### FEAT-401 — Regression after patch (Reopened, Dev)
`
    const candidates = extractAnalogGateCandidates(content)
    expect(candidates).toHaveLength(1)
    expect(candidates[0].knowledge_pack_row_id).toBe('FEAT-401')
    expect(candidates[0].required_gate).toBe(true)
  })

  it('does NOT return closed defects (Done status)', () => {
    const content = `## Done Defects

### FEAT-300 — Fixed already (Done, Dev)
`
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    const candidates = extractAnalogGateCandidates(content)
    expect(candidates).toHaveLength(0)
    consoleSpy.mockRestore()
  })

  it('returns empty array when file content is empty string', () => {
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    const candidates = extractAnalogGateCandidates('')
    expect(candidates).toHaveLength(0)
    consoleSpy.mockRestore()
  })
})

describe('extractAnalogGateCandidates — Jira key with digits in project prefix', () => {
  it('parses project keys that mix letters and digits (e.g. QA2-123)', () => {
    const content = `## Open Defects
### QA2-123 — Report exporter crashes on empty dataset (To Do, Dev)
`
    const candidates = extractAnalogGateCandidates(content)
    expect(candidates).toHaveLength(1)
    expect(candidates[0].knowledge_pack_row_id).toBe('QA2-123')
  })

  it('parses project keys with multiple digits (e.g. CI12-45)', () => {
    const content = `## Open Defects
### CI12-45 — Build fails on cold cache (Reopened, Dev)
`
    const candidates = extractAnalogGateCandidates(content)
    expect(candidates).toHaveLength(1)
    expect(candidates[0].knowledge_pack_row_id).toBe('CI12-45')
  })
})

describe('extractAnalogGateCandidates — DEFECT_SECTION_RE word boundaries', () => {
  it('does NOT treat a "Debug" section as a defect section via bug substring', () => {
    // "Debug Log" contains "bug" as a substring; the old regex false-matched.
    // A section titled "Debug Log" should NOT collect non-defect-title issues.
    const content = `## Debug Log
### PROJ-999 — Some helpful debug trace (To Do, Dev)
`
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    const candidates = extractAnalogGateCandidates(content)
    expect(candidates).toHaveLength(0)
    consoleSpy.mockRestore()
  })

  it('still matches "Open Defects" as a defect section', () => {
    const content = `## Open Defects
### PROJ-1 — Real defect (To Do, Dev)
`
    const candidates = extractAnalogGateCandidates(content)
    expect(candidates).toHaveLength(1)
    expect(candidates[0].knowledge_pack_row_id).toBe('PROJ-1')
  })

  it('still matches "Known Bugs" as a defect section', () => {
    const content = `## Known Bugs
### PROJ-2 — Real bug (To Do, Dev)
`
    const candidates = extractAnalogGateCandidates(content)
    expect(candidates).toHaveLength(1)
    expect(candidates[0].knowledge_pack_row_id).toBe('PROJ-2')
  })
})

describe('extractAnalogGateCandidates — BCIN-7289 fixture headings', () => {
  it('parses BCIN-7799 open defect from fixture-style content', () => {
    const content = `## Open Defects (To Do Status)

### BCIN-7799 — Loading indicator loops after 'Resume Data Retrieval' (To Do, Wei Irene Jiang)
**Scenario**: Something.

### BCIN-7709 — Multiple confirm-to-close popups when clicking X rapidly (To Do, Kai Wang)
**Scenario**: Something else.
`
    const candidates = extractAnalogGateCandidates(content)
    const ids = candidates.map((c) => c.knowledge_pack_row_id)
    expect(ids).toContain('BCIN-7799')
    expect(ids).toContain('BCIN-7709')
  })
})

describe('extractAnalogGateCandidates — dash variance (CODE-1)', () => {
  it('parses em-dash (U+2014) separator', () => {
    const content = `## Open Defects (To Do Status)
### FEAT-1 \u2014 Title here (To Do, Dev)
`
    const candidates = extractAnalogGateCandidates(content)
    expect(candidates).toHaveLength(1)
    expect(candidates[0].knowledge_pack_row_id).toBe('FEAT-1')
  })

  it('parses en-dash (U+2013) separator', () => {
    const content = `## Open Defects (To Do Status)
### FEAT-2 \u2013 Title here (To Do, Dev)
`
    const candidates = extractAnalogGateCandidates(content)
    expect(candidates).toHaveLength(1)
    expect(candidates[0].knowledge_pack_row_id).toBe('FEAT-2')
  })

  it('parses hyphen (-) separator', () => {
    const content = `## Open Defects (To Do Status)
### FEAT-3 - Title here (To Do, Dev)
`
    const candidates = extractAnalogGateCandidates(content)
    expect(candidates).toHaveLength(1)
    expect(candidates[0].knowledge_pack_row_id).toBe('FEAT-3')
  })

  it('parses double-hyphen (--) separator', () => {
    const content = `## Open Defects (To Do Status)
### FEAT-4 -- Title here (To Do, Dev)
`
    const candidates = extractAnalogGateCandidates(content)
    expect(candidates).toHaveLength(1)
    expect(candidates[0].knowledge_pack_row_id).toBe('FEAT-4')
  })
})

describe('extractAnalogGateCandidates — normalizeCandidate conformance (CODE-2)', () => {
  it('every extracted candidate has the full normalized field set', () => {
    const content = `## Open Defects (To Do Status)
### FEAT-10 \u2014 Some defect (To Do, Dev)
`
    const candidates = extractAnalogGateCandidates(content)
    expect(candidates).toHaveLength(1)
    const c = candidates[0]
    expect(c).toHaveProperty('knowledge_pack_row_id')
    expect(c).toHaveProperty('row_type')
    expect(c).toHaveProperty('title')
    expect(c).toHaveProperty('required_gate')
    expect(c).toHaveProperty('status')
    expect(c).toHaveProperty('match_method')
    expect(c).toHaveProperty('query_source')
    expect(c).toHaveProperty('score')
  })
})

describe('extractAnalogGateCandidates — malformed file throws (CODE-3)', () => {
  it('throws when passed non-string input', () => {
    expect(() => extractAnalogGateCandidates(null)).toThrow()
  })

  it('throws when passed a Buffer (not a decoded string)', () => {
    expect(() => extractAnalogGateCandidates(Buffer.from('bad'))).toThrow()
  })
})

describe('extractAnalogGateCandidates — zero candidates advisory', () => {
  it('returns empty array when file is well-formed but has no ### ISSUE headings', () => {
    const content = `# Jira Related Issues

## Purpose
No issues here.

## Key Delivery Stories
No defects listed.
`
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {})
    const candidates = extractAnalogGateCandidates(content)
    expect(candidates).toHaveLength(0)
    consoleSpy.mockRestore()
  })

  it('logs a PHASE_3_ADVISORY when file parses but yields 0 candidates', () => {
    const content = `# Jira Related Issues\n\n## Purpose\nNothing here.\n`
    const logs = []
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation((...args) => logs.push(args.join(' ')))
    extractAnalogGateCandidates(content)
    consoleSpy.mockRestore()
    expect(logs.some((l) => l.includes('PHASE_3_ADVISORY'))).toBe(true)
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// buildCoverageLedgerArtifacts — regression
// ─────────────────────────────────────────────────────────────────────────────

describe('buildCoverageLedgerArtifacts — existing behaviour preserved', () => {
  it('produces json and markdown with feature_id', () => {
    const result = buildCoverageLedgerArtifacts({ featureId: 'FEAT-1', candidates: [] })
    expect(result.json.feature_id).toBe('FEAT-1')
    expect(result.markdown).toContain('# Coverage Ledger')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// collectRequiredAnalogRowIds — regression
// ─────────────────────────────────────────────────────────────────────────────

describe('collectRequiredAnalogRowIds — regression', () => {
  it('returns ids of required analog_gate candidates', () => {
    const candidates = [
      { knowledge_pack_row_id: 'FEAT-1', row_type: 'analog_gate', required_gate: true, status: 'unmapped' },
      { knowledge_pack_row_id: 'FEAT-2', row_type: 'analog_gate', required_gate: false, status: 'unmapped' },
    ]
    expect(collectRequiredAnalogRowIds(candidates)).toEqual(['FEAT-1'])
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// extractAnalogGateCandidates — deduplication (adversarial regression)
// ─────────────────────────────────────────────────────────────────────────────

describe('extractAnalogGateCandidates — deduplication', () => {
  it('returns only one candidate when the same issue key appears in two sections', () => {
    const content = [
      '## Open Defects',
      '### PROJ-77 — Widget crash (To Do, Unassigned)',
      '## Known Issues',
      '### PROJ-77 — Widget crash (To Do, Unassigned)',
    ].join('\n')
    const candidates = extractAnalogGateCandidates(content)
    expect(candidates.filter((c) => c.knowledge_pack_row_id === 'PROJ-77')).toHaveLength(1)
  })
})
