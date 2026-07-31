import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { partitionBacktestEvidence } from '../../lib/evidence/backtestEvidenceCutoff.mjs'

const fixture = JSON.parse(readFileSync(
  join(import.meta.dirname, 'fixtures', 'backtest_evidence_BCIN-8194.json'), 'utf8',
))

describe('partitionBacktestEvidence', () => {
  it('retains only pre-cutoff mutable content and exact-key changes', () => {
    const result = partitionBacktestEvidence(fixture.rows, { asOf: fixture.as_of })

    expect(result.retained.map(({ evidence_id }) => evidence_id)).toEqual([
      'description-r1', 'comment-pre', 'PR-23871',
    ])
    expect(result.quarantined.map(({ evidence_id }) => evidence_id)).toEqual([
      'description-r2', 'comment-post', 'PR-24100',
    ])
  })

  it('names whether evidence itself or its discovery key crossed the cutoff', () => {
    const result = partitionBacktestEvidence(fixture.rows, { asOf: fixture.as_of })
    expect(result.quarantined.find(({ evidence_id }) => evidence_id === 'description-r2').quarantine_reason)
      .toBe('observed_after_cutoff')
    expect(result.quarantined.find(({ evidence_id }) => evidence_id === 'PR-24100').quarantine_reason)
      .toBe('source_key_created_after_cutoff')
    expect(result.quarantined.every((row) => !Object.hasOwn(row, 'content'))).toBe(true)
  })

  it('fails closed when timestamp or provenance is absent', () => {
    const result = partitionBacktestEvidence([
      { evidence_id: 'missing-time', evidence_kind: 'jira_comment', provenance: { source: 'jira_comment' }, content: 'x' },
      { evidence_id: 'missing-provenance', evidence_kind: 'github_change', observed_at: '2026-07-18T00:00:00Z', content: 'y' },
    ], { asOf: fixture.as_of })

    expect(result.retained).toEqual([])
    expect(result.quarantined.map(({ quarantine_reason }) => quarantine_reason)).toEqual([
      'invalid_or_missing_observed_at', 'invalid_or_missing_provenance',
    ])
  })
})
