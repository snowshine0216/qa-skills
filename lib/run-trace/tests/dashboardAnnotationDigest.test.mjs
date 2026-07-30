// The consolidated annotation view — every note an operator has written, across
// every run, in one place.
//
// Until now annotations were readable only one run at a time: the store is one
// JSONL file per run and `readAnnotations` takes a single coordinate. That made
// the store answer "what did I write about THIS run" and not "what have I
// flagged", which is the question an operator actually opens the board with.
//
// Pure, and pinned by tracePurity.test.mjs — the digest is handed record sets
// that the edge collected, exactly as buildRunDetail is handed a directory walk.
import { describe, it, expect } from 'vitest'
import { buildAnnotation } from '../annotations.mjs'
import { buildAnnotationDigest, runKeyOf } from '../dashboard/annotationDigest.mjs'
import { DASHBOARD_VIEW_SCHEMA_VERSION } from '../dashboard/viewModel.mjs'

const QPO = 'qa-plan-orchestrator'
const QBT = 'qa-browser-test'

const note = ({ id, at, skill = QPO, feature = 'BCIN-8194', runId = 'run-a', severity = 'note', body = 'a note', kind = 'run', ref = null, retracted = false }) =>
  buildAnnotation({
    id,
    createdAt: at,
    author: 'xuyin@Strategy.com',
    target: { skill, feature, run_id: runId, kind, ref },
    severity,
    body,
    retracted,
  })

const set = (skill, feature, runId, records, over = {}) =>
  ({ skill, feature, run_id: runId, records, unparsable_lines: 0, error: null, ...over })

describe('runKeyOf', () => {
  it('keys a run by all three coordinates, so two skills working one feature never collide', () => {
    expect(runKeyOf(QPO, 'BCIN-8194', 'run-a')).toBe('qa-plan-orchestrator|BCIN-8194|run-a')
    expect(runKeyOf(QPO, 'BCIN-8194', 'run-a')).not.toBe(runKeyOf(QBT, 'BCIN-8194', 'run-a'))
  })
})

describe('buildAnnotationDigest', () => {
  const digest = buildAnnotationDigest([
    set(QPO, 'BCIN-8194', 'run-a', [
      note({ id: 'a1', at: '2026-07-28T09:00:00.000Z', severity: 'error', body: 'phase7 died on a resume race', kind: 'phase', ref: 'phase7' }),
      note({ id: 'a2', at: '2026-07-29T09:00:00.000Z', severity: 'note', body: 'reran fine' }),
    ]),
    set(QBT, 'BCIN-8194', 'run-b', [
      note({ id: 'b1', at: '2026-07-30T09:00:00.000Z', skill: QBT, runId: 'run-b', severity: 'blocker', body: 'cannot execute the plan at all' }),
    ]),
    set(QPO, 'BCED-4819', 'run-c', [
      note({ id: 'c1', at: '2026-07-27T09:00:00.000Z', feature: 'BCED-4819', runId: 'run-c', body: 'nothing wrong, just slow' }),
    ]),
  ])

  it('stamps the view schema, like every other view this page renders', () => {
    expect(digest.schema_version).toBe(DASHBOARD_VIEW_SCHEMA_VERSION)
  })

  it('lists every annotation across every run and skill in one collection', () => {
    expect(digest.entries.map((row) => row.annotation_id)).toHaveLength(4)
    expect(digest.total).toBe(4)
  })

  // Newest first: the panel answers "what have I flagged lately", and the
  // operator's most recent judgement is the one they are still holding.
  it('orders the entries newest-first', () => {
    expect(digest.entries.map((row) => row.annotation_id)).toEqual(['b1', 'a2', 'a1', 'c1'])
  })

  it('carries the run coordinates on every entry, so a row can link to its run', () => {
    const [newest] = digest.entries
    expect(newest).toMatchObject({ skill: QBT, feature: 'BCIN-8194', run_id: 'run-b' })
    expect(newest.body).toBe('cannot execute the plan at all')
  })

  it('counts by severity, which is what a header can state without walking again', () => {
    expect(digest.by_severity).toEqual({ note: 2, error: 1, blocker: 1 })
  })

  it('counts the runs and feature keys carrying at least one annotation', () => {
    expect(digest.runs_annotated).toBe(3)
    expect(digest.features_annotated).toBe(2)
  })

  // The tag on a row needs one number and one tone, and computing either by
  // walking the entry list per row is how a board with 56 runs gets slow.
  it('indexes counts by run, with the highest severity present', () => {
    expect(digest.counts_by_run[runKeyOf(QPO, 'BCIN-8194', 'run-a')])
      .toEqual({ total: 2, note: 1, error: 1, blocker: 0, max_severity: 'error' })
    expect(digest.counts_by_run[runKeyOf(QBT, 'BCIN-8194', 'run-b')])
      .toEqual({ total: 1, note: 0, error: 0, blocker: 1, max_severity: 'blocker' })
  })

  it('indexes counts by feature key, summing across the skills that worked it', () => {
    expect(digest.counts_by_feature['BCIN-8194'])
      .toEqual({ total: 3, note: 1, error: 1, blocker: 1, max_severity: 'blocker' })
    expect(digest.counts_by_feature['BCED-4819'].max_severity).toBe('note')
  })

  it('answers an empty digest for no sets rather than throwing at the render layer', () => {
    const empty = buildAnnotationDigest([])
    expect(empty.entries).toEqual([])
    expect(empty.total).toBe(0)
    expect(empty.counts_by_run).toEqual({})
  })

  it('treats a non-array argument as no sets', () => {
    for (const input of [null, undefined, {}, 'run-a', 7]) {
      expect(() => buildAnnotationDigest(input), JSON.stringify(input) ?? 'undefined').not.toThrow()
      expect(buildAnnotationDigest(input).total).toBe(0)
    }
  })
})

describe('buildAnnotationDigest — the fold is the annotation model’s, not a second one', () => {
  it('shows a corrected annotation once, at its latest wording', () => {
    const digest = buildAnnotationDigest([set(QPO, 'BCIN-8194', 'run-a', [
      note({ id: 'a1', at: '2026-07-28T09:00:00.000Z', body: 'first wording' }),
      note({ id: 'a1', at: '2026-07-29T09:00:00.000Z', body: 'corrected wording' }),
    ])])

    expect(digest.total).toBe(1)
    expect(digest.entries[0].body).toBe('corrected wording')
    expect(digest.entries[0].revisions).toBe(2)
  })

  it('drops a retracted annotation from the counts a row is tagged with', () => {
    const digest = buildAnnotationDigest([set(QPO, 'BCIN-8194', 'run-a', [
      note({ id: 'a1', at: '2026-07-28T09:00:00.000Z' }),
      note({ id: 'a1', at: '2026-07-29T09:00:00.000Z', retracted: true, body: '' }),
    ])])

    expect(digest.total).toBe(0)
    expect(digest.counts_by_run[runKeyOf(QPO, 'BCIN-8194', 'run-a')]).toBeUndefined()
  })
})

describe('buildAnnotationDigest — damage is reported, never absorbed', () => {
  const digest = buildAnnotationDigest([
    set(QPO, 'BCIN-8194', 'run-a', [note({ id: 'a1', at: '2026-07-28T09:00:00.000Z' })], { unparsable_lines: 3 }),
    set(QPO, 'BCIN-8194', 'run-x', [], { error: 'EACCES: permission denied' }),
  ])

  // A store whose reader quietly drops what it cannot parse reports fewer
  // annotations than were written and gives no hint that it did. The digest is
  // the one place a total is stated, so it is the one place that has to say
  // when the total is short.
  it('totals the unparsable lines across every run rather than swallowing them', () => {
    expect(digest.unparsable_lines).toBe(3)
  })

  it('names each run whose file could not be read, instead of counting it as empty', () => {
    expect(digest.unreadable).toEqual([
      { skill: QPO, feature: 'BCIN-8194', run_id: 'run-x', error: 'EACCES: permission denied' },
    ])
  })
})
