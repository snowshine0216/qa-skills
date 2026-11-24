import { describe, expect, it } from 'vitest'
import { featureRow, populationItems } from '../../../lib/readers/delivery/features.mjs'
import { statusTransitions } from '../../../lib/readers/delivery/transitions.mjs'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { storedHash } from '../../../lib/readers/jira/rows.mjs'
import { fixture, population } from './fakeJira.mjs'

const READ_AT = '2026-11-24T08:00:00.000Z'
const [feature, plainFeature] = population().features
const story = population().stories[0]
const transitions = statusTransitions([...fixture('changelog-BCIN-6000-0').values, ...fixture('changelog-BCIN-6000-2').values])

const build = (issue, extra = {}) => featureRow({
  issue, kind: 'feature', release: '26.12', history: { transitions, reason: null },
  familyKeys: ['BCIN-6000', 'BCIN-6100'], aiTested: true, readAt: READ_AT, ...extra,
})

describe('featureRow: one delivery-feature row per feature × release', () => {
  it('carries the spec §4 facts and a release-scoped id and source kind', () => {
    const row = build(feature)
    expect(row).toMatchObject({
      id: 'delivery-feature:26.12:BCIN-6000', lane: 'delivery-feature', date: '2026-08-03',
      project: 'BCIN', view: null, job: null, model: null,
      source: { kind: 'delivery-jira@26.12', ref: 'jira:BCIN-6000', readAt: READ_AT },
    })
    expect(row.facts).toEqual({
      key: 'BCIN-6000', kind: 'feature', release: '26.12', releaseDate: '2026-12-15',
      summary: 'Export dossier to PDF with bookmarks', status: 'Validated', qaOwner: 'QA One', assignee: 'Dev One',
      transitions, transitionsReason: null,
      firstInProgress: '2026-09-01T02:00:00.000Z', firstReadyForValidation: '2026-10-01T02:00:00.000Z',
      firstValidationInProgress: '2026-10-05T01:30:00.000Z', firstDoneOrValidated: '2026-10-20T10:00:00.000Z',
      familyKeys: ['BCIN-6000', 'BCIN-6100'], aiTested: true,
    })
    expect(row.source.hash).toBe(storedHash(row.facts))
    expect(validateRow(row)).toEqual({ ok: true, errors: [] })
  })

  it('never stores account ids, only display names', () => {
    expect(JSON.stringify(build(feature))).not.toMatch(/5c6689ca27daf22edc5dc5be|557058:/)
  })

  it('an unreadable changelog keeps the row: transitions null with the reason, entries null', () => {
    const row = build(plainFeature, { history: { transitions: null, reason: 'CHANGELOG_UNREADABLE' }, aiTested: false })
    expect(row.facts).toMatchObject({ transitions: null, transitionsReason: 'CHANGELOG_UNREADABLE', firstInProgress: null, firstDoneOrValidated: null, assignee: null, aiTested: false })
    expect(validateRow(row).ok).toBe(true)
  })

  it('an ER story is kind er-story; a missing Release version gives releaseDate null', () => {
    const bare = { ...story, fields: { ...story.fields, customfield_10422: null } }
    expect(build(bare, { kind: 'er-story' }).facts).toMatchObject({ kind: 'er-story', releaseDate: null, qaOwner: null })
  })
})

describe('populationItems: features then ER stories, one per key', () => {
  it('tags the kind and quarantines an issue without a usable key or fields', () => {
    const out = populationItems([feature, { key: 'nope', fields: {} }], [story, feature])
    expect(out.items.map((i) => [i.issue.key, i.kind])).toEqual([['BCIN-6000', 'feature'], ['BCIN-6386', 'er-story']])
    expect(out.quarantine).toEqual([{ ref: 'jira:nope', reason: 'BAD_KEY', detail: null }])
  })
})
