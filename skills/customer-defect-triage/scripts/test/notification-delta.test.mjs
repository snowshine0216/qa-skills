import { describe, expect, it } from 'vitest'
import { deriveMaterialDeltas } from '../lib/notification/delta.mjs'

const T0 = '2026-08-12T01:00:00.000Z'
const T1 = '2026-08-12T02:00:00.000Z'

const row = (overrides = {}) => ({
  issueKey: 'BCDA-3401',
  inTriage: true,
  category: 'Unscheduled · Needs human review',
  priority: 'Major',
  status: 'Open',
  assignee: null,
  lastMeaningfulProgressAt: T0,
  disposition: 'human_review_required',
  proposedQePOC: null,
  recentAssignment: null,
  noProgress14Days: false,
  processedBy: [],
  summary: 'Sanitized title',
  commentExcerpt: 'bounded excerpt',
  fetchAt: T0,
  updated: T0,
  ...overrides,
})

const snap = (rows, overrides = {}) => ({ rows, health: null, fetchAt: T0, ...overrides })

const kinds = (deltas) => deltas.map((delta) => delta.kind)

describe('deriveMaterialDeltas', () => {
  it('membership changes', () => {
    const deltas = deriveMaterialDeltas({
      previous: snap([]),
      next: snap([row({ inTriage: true })]),
    })
    expect(deltas).toHaveLength(1)
    expect(deltas[0]).toMatchObject({
      kind: 'membership', issueKey: 'BCDA-3401', material: true,
    })
    expect(deltas[0].processedBy).toEqual([])
    expect(deltas[0]).not.toHaveProperty('processed')
    expect(deriveMaterialDeltas({
      previous: snap([row({ inTriage: true })]),
      next: snap([row({ inTriage: false })]),
    }).map((delta) => delta.kind)).toEqual(['membership'])
    const enter = deriveMaterialDeltas({ previous: snap([]), next: snap([row()]) })[0]
    const replay = deriveMaterialDeltas({ previous: snap([]), next: snap([row()]) })[0]
    const exit = deriveMaterialDeltas({
      previous: snap([row()]), next: snap([row({ inTriage: false })]),
    })[0]
    expect(enter.actionId).toBe(replay.actionId)
    expect(enter.actionId).not.toBe(exit.actionId)
    expect(enter.actionId).not.toBe(`membership:${row().issueKey}`)
  })

  it('category changes', () => {
    const deltas = deriveMaterialDeltas({
      previous: snap([row()]),
      next: snap([row({ category: 'Escalated', escalated: true })]),
    })
    expect(kinds(deltas)).toEqual(['category'])
    expect(deltas[0].material).toBe(true)
  })

  it('progress changes', () => {
    const status = deriveMaterialDeltas({
      previous: snap([row()]),
      next: snap([row({ status: 'In Progress', lastMeaningfulProgressAt: T1 })]),
    })
    const processors = deriveMaterialDeltas({
      previous: snap([row()]),
      next: snap([row({ processedBy: ['qe-1'], lastMeaningfulProgressAt: T1 })]),
    })
    expect(kinds(status)).toEqual(['progress'])
    expect(kinds(processors)).toEqual(['progress'])
    expect(processors[0].processedBy).toEqual(['qe-1'])
    expect(processors[0]).not.toHaveProperty('processed')
  })

  it('proposal changes', () => {
    const deltas = deriveMaterialDeltas({
      previous: snap([row()]),
      next: snap([row({
        category: 'Unscheduled · AI proposed',
        disposition: 'accepted',
        proposedQePOC: { accountId: 'qe-1' },
      })]),
    })
    expect(kinds(deltas)).toContain('proposal')
    expect(deltas.every((delta) => delta.material)).toBe(true)
  })

  it('reconciliation changes', () => {
    const deltas = deriveMaterialDeltas({
      previous: snap([row()]),
      next: snap([row({
        recentAssignment: { presentation: 'Assignment reconciliation' },
      })]),
    })
    expect(kinds(deltas)).toEqual(['reconciliation'])
  })

  it('warning changes', () => {
    const warned = deriveMaterialDeltas({
      previous: snap([row()]),
      next: snap([row({ noProgress14Days: true })]),
    })
    const recovered = deriveMaterialDeltas({
      previous: snap([row({ noProgress14Days: true })]),
      next: snap([row({ noProgress14Days: false, lastMeaningfulProgressAt: T1 })]),
    })
    expect(kinds(warned)).toEqual(['warning'])
    expect(kinds(recovered)).toEqual(expect.arrayContaining(['warning']))
  })

  it('health changes', () => {
    const deltas = deriveMaterialDeltas({
      previous: snap([row()], { health: { status: 'ok' } }),
      next: snap([row()], { health: { status: 'degraded', reason: 'jira_freshness' } }),
    })
    expect(kinds(deltas)).toEqual(['health'])
    expect(deltas[0].material).toBe(true)
  })

  it('cosmetic no-op', () => {
    const previous = snap([row()])
    const cosmetic = snap([row({
      summary: 'Reformatted title',
      commentExcerpt: 'new excerpt',
      fetchAt: T1,
      updated: T1,
    })], { fetchAt: T1 })
    const unchanged = deriveMaterialDeltas({ previous, next: snap([row()]) })
    const textOnly = deriveMaterialDeltas({ previous, next: cosmetic })
    expect(unchanged).toEqual([])
    expect(textOnly).toEqual([])
  })

  it('emits attention-entry when needsAttention flips false to true', () => {
    const sitting = row({ needsAttention: true })
    const entered = deriveMaterialDeltas({
      previous: snap([row({ needsAttention: false })]),
      next: snap([sitting]),
    })
    const missingPrev = deriveMaterialDeltas({
      previous: snap([]),
      next: snap([sitting]),
    })
    const stayed = deriveMaterialDeltas({
      previous: snap([sitting]),
      next: snap([sitting]),
    })
    expect(kinds(entered)).toEqual(['attention-entry'])
    expect(entered[0]).toMatchObject({
      kind: 'attention-entry', issueKey: 'BCDA-3401', material: true,
    })
    expect(kinds(missingPrev)).toEqual(['membership', 'attention-entry'])
    expect(kinds(stayed)).toEqual([])
  })
})

