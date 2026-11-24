// delivery-pr rows (SPEC-feature-delivery §4 lane, plan D3): one per (PR, defect key) × release. Pure.
import { describe, expect, it } from 'vitest'
import { prRow } from '../../../lib/readers/delivery/prs.mjs'
import { prRecord } from '../../../lib/readers/delivery/prSearch.mjs'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { goldenHits } from './fakeGh.mjs'

const READ_AT = '2026-11-24T08:00:00.000Z'
const CONFIG = { mossLogin: 'svs-moss_mstr', mossLabel: 'defect-fix-by-mstr-agent-coding' }
const record = (number) => prRecord(goldenHits().find((h) => h.number === number))
const row = (number, key) => prRow({ record: record(number), key, release: '26.12', config: CONFIG, readAt: READ_AT })

describe('prRow', () => {
  it('a merged MOSS PR: id with release, repo#number and key; mergedAt = closedAt; MOSS label; github source kind', () => {
    const r = row(1899, 'BCIN-10864')
    expect(r).toMatchObject({
      id: 'delivery-pr:26.12:mstr-kiai/react-report-editor#1899:BCIN-10864', lane: 'delivery-pr', date: '2026-11-17', project: 'BCIN',
      view: null, job: null, model: null,
      facts: {
        key: 'BCIN-10864', release: '26.12', repo: 'mstr-kiai/react-report-editor', number: 1899,
        url: 'https://github.com/mstr-kiai/react-report-editor/pull/1899', author: 'svs-moss_mstr', authorClass: 'moss', state: 'merged',
        createdAt: '2026-11-17T08:00:00Z', mergedAt: '2026-11-18T03:10:00Z', closedAt: '2026-11-18T03:10:00Z',
        labels: ['defect-fix-by-mstr-agent-coding'], mossLabel: true,
      },
      source: { kind: 'delivery-github@26.12', ref: 'github:mstr-kiai/react-report-editor#1899', readAt: READ_AT },
    })
    expect(r.source.hash).toMatch(/^sha256:[0-9a-f]{64}$/)
    expect(validateRow(r)).toEqual({ ok: true, errors: [] })
  })

  it('a person\'s PR is authorClass person; a closed PR has no mergedAt; a MOSS PR without the label still is MOSS', () => {
    expect(row(17539, 'BCIN-10865').facts).toMatchObject({ author: 'kawang_mstr', authorClass: 'person', mossLabel: false, mergedAt: '2026-11-18T01:35:40Z' })
    expect(row(939, 'BCIN-10865').facts).toMatchObject({ authorClass: 'moss', state: 'closed', mergedAt: null, closedAt: '2026-11-18T01:20:10Z' })
    expect(row(1898, 'BCIN-10870').facts).toMatchObject({ authorClass: 'moss', labels: [], mossLabel: false })
    expect(row(1927, 'BCIN-10935').facts).toMatchObject({ state: 'open', mergedAt: null, closedAt: null })
  })

  it('T5: a closed MOSS PR carries closeComment (null when not read or none); no other PR has the fact', () => {
    const read = { author: 'enli_mstr', createdAt: '2026-11-21T09:58:00Z', body: 'string will update automatically. close PR' }
    const withRead = prRow({ record: { ...record(944), closeComment: read }, key: 'BCIN-10936', release: '26.12', config: CONFIG, readAt: READ_AT })
    expect(withRead.facts.closeComment).toEqual(read)
    expect(validateRow(withRead)).toEqual({ ok: true, errors: [] })
    expect(row(944, 'BCIN-10936').facts.closeComment).toBeNull()
    expect(Object.hasOwn(row(1899, 'BCIN-10864').facts, 'closeComment')).toBe(false)
    expect(Object.hasOwn(row(1927, 'BCIN-10935').facts, 'closeComment')).toBe(false)
    expect(Object.hasOwn(row(17539, 'BCIN-10865').facts, 'closeComment')).toBe(false)
  })

  it('the same record gives the same row (hash) whether it was searched now or read from the cache', () => {
    expect(row(1899, 'BCIN-10864')).toEqual(prRow({ record: JSON.parse(JSON.stringify(record(1899))), key: 'BCIN-10864', release: '26.12', config: CONFIG, readAt: READ_AT }))
  })
})
