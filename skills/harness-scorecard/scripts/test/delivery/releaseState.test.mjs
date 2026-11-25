// The Releases panel lines (SPEC-feature-delivery §3.1): release date from stored rows, state, and the
// last sync from the latest delivery@<r> receipt. Pure.
import { describe, expect, it } from 'vitest'
import { releaseStates } from '../../lib/delivery/releaseState.mjs'
import { defectRow, deliveryRow } from '../metrics/delivery/deliveryFixtures.mjs'

const t = (from, to, at) => ({ from, to, at })
const moves = [t('To Do', 'In Progress', '2026-11-13T10:00:00.000Z')]
const prRow = (release, repo, number, key) => ({ id: `delivery-pr:${release}:${repo}#${number}:${key}`, lane: 'delivery-pr', facts: { key, release, repo, number } })
const rows = [
  deliveryRow('BCIN-1', { status: 'In Progress', transitions: moves }),
  deliveryRow('BCIN-2', { status: 'In Progress', transitions: moves }),
  deliveryRow('BCIN-3', { kind: 'er-story', status: 'In Progress', transitions: moves }),
  // §3.1 "defects read, PRs read": BCIN-10 is joined to two features (two rows, one defect); 27.1 is another release.
  defectRow('BCIN-1', 'BCIN-10', { created: '2026-11-14T00:00:00.000Z' }),
  defectRow('BCIN-2', 'BCIN-10', { created: '2026-11-14T00:00:00.000Z' }),
  defectRow('BCIN-2', 'BCIN-11', { created: '2026-11-15T00:00:00.000Z' }),
  defectRow('BCIN-7', 'BCIN-12', { release: '27.1', created: '2026-11-15T00:00:00.000Z' }),
  // One PR carrying two defect keys is one PR read; o/r#2 is a second one; the 27.1 PR is not counted.
  prRow('26.12', 'o/r', 1, 'BCIN-10'), prRow('26.12', 'o/r', 1, 'BCIN-11'), prRow('26.12', 'o/r', 2, 'BCIN-11'), prRow('27.1', 'o/r', 3, 'BCIN-12'),
]
const receipt = (sourceId, finishedAt, extra = {}) => ({ sourceId, startedAt: finishedAt, finishedAt, status: 'ok', itemsRead: 3, quarantined: [], warnings: [], error: null, ...extra })

describe('releaseStates', () => {
  it('a synced release: its date, live before release date + 90 days, and the latest receipt', () => {
    const receipts = [
      receipt('delivery@26.12', '2026-11-20T01:00:00.000Z', { status: 'error', error: 'AUTH' }),
      receipt('delivery@26.12', '2026-11-24T01:00:00.000Z', { status: 'partial', warnings: [{ code: 'CHANGELOG_FAILED' }, { code: 'X' }] }),
      receipt('jira', '2026-11-25T01:00:00.000Z'),
    ]
    expect(releaseStates({ tracked: ['26.12'], rows, receipts, asOf: '2026-11-24' })).toEqual([{
      release: '26.12', releaseDate: '2026-12-15', state: 'live',
      lastSync: { at: '2026-11-24T01:00:00.000Z', status: 'partial', features: 2, erStories: 1, defects: 2, prs: 2, warnings: 2, error: null },
    }])
  })

  it('frozen more than 90 days after the release date', () => {
    const receipts = [receipt('delivery@26.12', '2026-11-24T01:00:00.000Z')]
    expect(releaseStates({ tracked: ['26.12'], rows, receipts, asOf: '2027-03-16' })[0].state).toBe('frozen')
  })

  it('a release with no receipt is never synced, with no date and no last sync', () => {
    expect(releaseStates({ tracked: ['27.1'], rows, receipts: [], asOf: '2026-11-24' })).toEqual([
      { release: '27.1', releaseDate: null, state: 'never synced', lastSync: null },
    ])
  })

  it('a failed last sync gives its error and no counts', () => {
    const receipts = [receipt('delivery@26.12', '2026-11-24T01:00:00.000Z', { status: 'error', error: 'NETWORK', itemsRead: 0 })]
    expect(releaseStates({ tracked: ['26.12'], rows, receipts, asOf: '2026-11-24' })[0].lastSync).toEqual({
      at: '2026-11-24T01:00:00.000Z', status: 'error', features: null, erStories: null, defects: null, prs: null, warnings: 0, error: 'NETWORK',
    })
  })
})
