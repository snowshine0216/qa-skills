// wdio_fix_run rounds: one approved fix plan per authorization_digest, work before the first approval is `draft`.
import { describe, expect, it } from 'vitest'
import { approvalsOf, digest8Of, effortIn, fixRounds, inRound, roundIdOf } from '../../lib/metrics/rounds.mjs'
import { DIGEST_1, DIGEST_2, DRAFT_PLAN, FOLDER, T, planWith, short } from './fixtures.mjs'

describe('digest8Of', () => {
  it('is the first 8 hex digits of a canonical digest, or of an already short one', () => {
    expect(digest8Of(DIGEST_1)).toBe(short(DIGEST_1))
    expect(digest8Of(short(DIGEST_1))).toBe(short(DIGEST_1))
  })

  it('is null for anything else', () => {
    expect(digest8Of('sha256:xyz')).toBeNull()
    expect(digest8Of(null)).toBeNull()
  })
})

describe('approvalsOf', () => {
  it('is empty for a plan with no approval yet', () => {
    expect(approvalsOf({ plan: DRAFT_PLAN, prior: [] })).toEqual([])
    expect(approvalsOf({ plan: null, prior: [] })).toEqual([])
  })

  it('ignores an approval that is not approved: true or has no valid time', () => {
    const plan = planWith(DIGEST_1, T('10:00:00'))
    expect(approvalsOf({ plan: { ...plan, approval: { ...plan.approval, approved: false } }, prior: [] })).toEqual([])
    expect(approvalsOf({ plan: { ...plan, approval: { ...plan.approval, approved_at: 'soon' } }, prior: [] })).toEqual([])
  })

  it('merges the current approval with the earlier ones in time order, one per digest (the earliest)', () => {
    const prior = [{ digest: DIGEST_1, approvedAt: T('10:00:00') }, { digest: short(DIGEST_1), approvedAt: T('10:30:00') }]
    expect(approvalsOf({ plan: planWith(DIGEST_2, T('11:00:00')), prior })).toEqual([
      { key: short(DIGEST_1), digest: DIGEST_1, approvedAt: T('10:00:00') },
      { key: short(DIGEST_2), digest: DIGEST_2, approvedAt: T('11:00:00') },
    ])
  })
})

describe('fixRounds', () => {
  it('is one open draft round with no approval', () => {
    expect(fixRounds([])).toEqual([{ key: 'draft', digest: null, approvedAt: null, start: null, end: null }])
  })

  it('splits time at each approval: (start, end], the last round open-ended', () => {
    const approvals = approvalsOf({ plan: planWith(DIGEST_2, T('11:00:00')), prior: [{ digest: DIGEST_1, approvedAt: T('10:00:00') }] })
    expect(fixRounds(approvals).map((r) => [r.key, r.start, r.end])).toEqual([
      ['draft', null, T('10:00:00')],
      [short(DIGEST_1), T('10:00:00'), T('11:00:00')],
      [short(DIGEST_2), T('11:00:00'), null],
    ])
  })
})

describe('inRound', () => {
  const round = { start: T('10:00:00'), end: T('11:00:00') }
  it('excludes the start and includes the end, so a moment is in exactly one round', () => {
    expect(inRound(round, T('10:00:00'))).toBe(false)
    expect(inRound(round, T('11:00:00'))).toBe(true)
    expect(inRound({ start: null, end: T('10:00:00') }, T('10:00:00'))).toBe(true)
    expect(inRound({ start: T('11:00:00'), end: null }, T('23:00:00'))).toBe(true)
  })
})

describe('roundIdOf and effortIn', () => {
  const rounds = fixRounds(approvalsOf({ plan: planWith(DIGEST_1, T('10:00:00')), prior: [] }))
  const ids = rounds.map((r) => roundIdOf(FOLDER, r))
  const effort = [
    { at: T('10:00:30'), activity: 'plan-approval', minutes: 3, round: ids[0] },
    { at: T('10:40:00'), activity: 'assertion-approval', minutes: 2, round: null },
    { at: T('09:00:00'), activity: 'plan-approval', minutes: 1, round: 'elsewhere@x' },
  ]

  it('names the round <folder>@<digest8|draft>', () => {
    expect(ids).toEqual([`${FOLDER}@draft`, `${FOLDER}@${short(DIGEST_1)}`])
  })

  it('takes an entry naming the round, else one naming no known round by its time; never both rounds', () => {
    expect(effortIn({ round: rounds[0], id: ids[0], ids, entries: effort }).map((e) => e.minutes)).toEqual([3, 1])
    expect(effortIn({ round: rounds[1], id: ids[1], ids, entries: effort }).map((e) => e.minutes)).toEqual([2])
  })
})
