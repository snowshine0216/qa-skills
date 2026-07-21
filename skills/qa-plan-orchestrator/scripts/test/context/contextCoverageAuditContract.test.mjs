import { describe, it, expect } from 'vitest'
import {
  validateContextIndex,
  validateContextCoverageAudit,
  validateArtifactInventoryCoverage,
} from '../../lib/context/contextCoverageAuditContract.mjs'

// Focused unit tests for the context-coverage-audit contract extracted from
// qaPlanValidators.mjs in Batch 3B. Imported from physical home, not the facade.

describe('validateContextIndex', () => {
  it('requires all context headings and a valid classification', () => {
    const result = validateContextIndex('')
    expect(result.ok).toBe(false)
    expect(result.failures.some((f) => f.includes('Missing required headings'))).toBe(true)
  })

  it('requires mandatory coverage candidates for user_facing features', () => {
    const content = [
      '## Feature Summary', 'x',
      '## Feature Classification', 'user_facing — per source artifact',
      '## Source Inventory', 'x', '## Primary User Journeys', 'x', '## Entry Points', 'x',
      '## Core Capability Families', 'x', '## Error / Recovery Behaviors', 'x',
      '## Known Risks / Regressions', 'x', '## Permissions / Auth / Data Constraints', 'x',
      '## Environment / Platform Constraints', 'x', '## Setup / Fixtures Needed', 'x',
      '## Unsupported / Deferred / Ambiguous', 'x',
      '## Mandatory Coverage Candidates', '',
      '## Traceability Map', '- fact one',
    ].join('\n')
    const result = validateContextIndex(content)
    expect(result.classification).toBe('user_facing')
    expect(result.failures.some((f) => f.includes('Mandatory coverage candidates are required'))).toBe(true)
  })
})

describe('validateContextCoverageAudit', () => {
  it('flags a missing required context-audit entry', () => {
    const result = validateContextCoverageAudit('', ['context/foo.md::## Section'])
    expect(result.failures).toContain('Missing context audit row for context/foo.md::## Section')
  })

  it('requires a mapped plan section when a row is marked consumed', () => {
    const content = '## Context Artifact Coverage Audit\n| context/foo.md | ## Section | consumed |  | pass | ok |'
    const result = validateContextCoverageAudit(content)
    expect(result.failures.some((f) => f.includes('must include a mapped plan section'))).toBe(true)
  })
})

describe('validateArtifactInventoryCoverage', () => {
  it('requires the Artifact Inventory section to be present', () => {
    expect(validateArtifactInventoryCoverage('nothing here').ok).toBe(false)
  })

  it('passes when inventory sub-bullet count matches section coverage rows', () => {
    const content = [
      '## Artifact Inventory',
      '- ## Section',
      '## Context Artifact Coverage Audit',
      '| context/foo.md | ## Section | consumed | plan section | pass | ok |',
    ].join('\n')
    expect(validateArtifactInventoryCoverage(content).ok).toBe(true)
  })
})
