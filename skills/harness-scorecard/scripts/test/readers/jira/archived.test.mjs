import { describe, expect, it } from 'vitest'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { archivedRow, classifyFetch, missingSeenKeys, normalizeSeenKeys, searchObservation } from '../../../lib/readers/jira/archived.mjs'

describe('archived detection (catalog §6a)', () => {
  it('seen keys may be strings or registry entries; junk is dropped', () => {
    expect(normalizeSeenKeys(['BCIN-1', { key: 'BCGM-2', presence: 'listed' }, 'nope', null, 'BCIN-1'])).toEqual(['BCIN-1', 'BCGM-2'])
  })

  it('QAC- keys link PRs to TCs and are never defects (owner decision 4): never seen keys', () => {
    expect(normalizeSeenKeys(['QAC-569', 'BCIN-1'])).toEqual(['BCIN-1'])
  })

  it('only a COMPLETE search makes a seen key a fetch candidate', () => {
    const listed = new Set(['BCIN-1'])
    expect(missingSeenKeys(['BCIN-1', 'BCIN-2'], listed, 'complete')).toEqual(['BCIN-2'])
    expect(missingSeenKeys(['BCIN-1', 'BCIN-2'], listed, 'partial')).toEqual([])
    expect(missingSeenKeys(['BCIN-1', 'BCIN-2'], listed, 'error')).toEqual([])
  })

  it('search status → seen-key observation kind', () => {
    expect(searchObservation('complete')).toEqual({ kind: 'missing-from-complete-search' })
    expect(searchObservation('partial')).toEqual({ kind: 'missing-from-partial-search' })
    expect(searchObservation('error')).toEqual({ kind: 'search-failed' })
  })

  it.each([
    [{ ok: false, code: 'NOT_FOUND' }, true, { kind: 'fetched', result: 'unreadable', projectReadable: true }],
    [{ ok: false, code: 'NOT_FOUND' }, false, { kind: 'fetched', result: 'unreadable', projectReadable: false }],
    [{ ok: true, body: { key: 'BCIN-2', fields: { labels: ['ai-filed'] } } }, true, { kind: 'fetched', result: 'present-with-label' }],
    [{ ok: true, body: { key: 'BCIN-2', fields: { labels: [] } } }, true, { kind: 'fetched', result: 'present-without-label' }],
    [{ ok: true, body: { key: 'BCIN-2', fields: { labels: [], archiveddate: '2026-11-01T00:00:00.000+0000' } } }, true, { kind: 'fetched', result: 'archived' }],
    [{ ok: false, code: 'NETWORK' }, true, null],
  ])('fetch %o (project readable %s) → %o', (fetch, projectReadable, expected) => {
    expect(classifyFetch(fetch, projectReadable)).toEqual(expected)
  })

  it('an archived row is a valid defect row with archived true and unknown facts null', () => {
    const row = archivedRow('BCIN-2', { kind: 'fetched', result: 'unreadable', projectReadable: true }, '2026-11-14T10:00:00.000Z')
    expect(row).toMatchObject({ id: 'defect:BCIN-2', project: 'BCIN', date: '2026-11-14', facts: { archived: true, labels: null, resolution: null, summary: null, assignee: null, mergedPrs: 0, factsComplete: false } })
    expect(row.source.kind).toBe('jira-issue')
    expect(validateRow(row)).toEqual({ ok: true, errors: [] })
  })
})
