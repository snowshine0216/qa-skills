import { describe, expect, it } from 'vitest'
import { contentDigest, latestRevisions } from '../../lib/ledger/latest.mjs'

const row = (overrides = {}) => ({
  id: 'defect:BCIN-1', lane: 'defect', date: '2026-10-30', project: 'BCIN', view: null, job: null, model: null,
  facts: { resolution: 'Done' },
  source: { kind: 'jira-search', ref: 'jira:BCIN-1', hash: 'sha256:a', readAt: '2026-11-14T10:00:00Z' },
  ...overrides,
})

describe('contentDigest', () => {
  it('ignores readAt and revision, so a re-read of identical content is unchanged', () => {
    const later = row({ revision: 4, source: { ...row().source, readAt: '2026-11-15T10:00:00Z' } })
    expect(contentDigest(later)).toBe(contentDigest(row()))
  })

  it('is independent of key order in facts', () => {
    expect(contentDigest(row({ facts: { a: 1, b: 2 } }))).toBe(contentDigest(row({ facts: { b: 2, a: 1 } })))
  })

  it('changes when a fact, dimension or source hash changes', () => {
    const base = contentDigest(row())
    expect(contentDigest(row({ facts: { resolution: 'Will Not Fix' } }))).not.toBe(base)
    expect(contentDigest(row({ project: 'BCDA' }))).not.toBe(base)
    expect(contentDigest(row({ source: { ...row().source, hash: 'sha256:b' } }))).not.toBe(base)
  })
})

describe('latestRevisions', () => {
  it('keeps only the highest revision per id and does not mutate its input', () => {
    const input = [row({ revision: 1 }), row({ revision: 3, facts: { x: 3 } }), row({ revision: 2 }), row({ id: 'defect:BCIN-2', revision: 1 })]
    const copy = structuredClone(input)
    const latest = latestRevisions(input)
    expect(latest.map((r) => [r.id, r.revision])).toEqual([['defect:BCIN-1', 3], ['defect:BCIN-2', 1]])
    expect(input).toEqual(copy)
  })
})
