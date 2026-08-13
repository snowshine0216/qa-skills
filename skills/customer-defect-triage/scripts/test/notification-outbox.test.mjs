import { describe, expect, it } from 'vitest'
import { deriveMaterialDeltas } from '../lib/notification/delta.mjs'
import { recordInclusionReceipt } from '../lib/notification/inclusion.mjs'
import { reduceOutboxState } from '../lib/notification/outbox.mjs'

const TZ = 'Asia/Shanghai'
const HOURLY = '2026-08-12T03:00:00.000Z'
const DAILY = '2026-08-12T10:00:00.000Z'
const POST_18 = '2026-08-12T10:30:00.000Z'
const WEEKEND_DAILY = '2026-08-15T10:00:00.000Z'
const NEXT_DAILY = '2026-08-13T10:00:00.000Z'

const row = (overrides = {}) => ({
  issueKey: 'BCDA-3420',
  inTriage: true,
  category: 'Unscheduled · Needs human review',
  processedBy: [],
  lastMeaningfulProgressAt: HOURLY,
  ...overrides,
})

const membershipDelta = (overrides = {}) => ({
  ...deriveMaterialDeltas({ previous: { rows: [] }, next: { rows: [row()] } })[0],
  at: HOURLY,
  actionId: 'act-3420',
  ...overrides,
})

const reduce = ({ outbox = null, deltas = [], now, timezone = TZ } = {}) =>
  reduceOutboxState({ outbox, deltas, now, timezone })

const itemsOf = (outbox, channel, kind) => (outbox.items ?? []).filter((item) =>
  (channel == null || item.channel === channel) && (kind == null || item.kind === kind))

describe('reduceOutboxState', () => {
  it('Teams-only hourly', () => {
    const outbox = reduce({ deltas: [membershipDelta()], now: HOURLY })
    expect(itemsOf(outbox, 'teams', 'hourly')).toHaveLength(1)
    expect(itemsOf(outbox, 'feishu')).toHaveLength(0)
    expect(outbox.items.every((item) => item.status === 'pending')).toBe(true)
    expect(outbox.inclusionReceipts).toEqual([])
    expect(outbox.items[0]).not.toHaveProperty('processed')
  })

  it('daily Teams+Feishu', () => {
    const seeded = reduce({ deltas: [membershipDelta({ at: HOURLY })], now: HOURLY })
    const outbox = reduce({ outbox: seeded, deltas: [], now: DAILY })
    const teams = itemsOf(outbox, 'teams', 'daily-summary')
    const feishu = itemsOf(outbox, 'feishu', 'daily-summary')
    expect(teams).toHaveLength(1)
    expect(feishu).toHaveLength(1)
    expect(teams[0]).toMatchObject({ summaryDate: '2026-08-12', channel: 'teams' })
    expect(feishu[0]).toMatchObject({ summaryDate: '2026-08-12', channel: 'feishu' })
    expect(teams[0].dedupeKey).toBe(feishu[0].dedupeKey.replace('feishu', 'teams'))
    expect(teams[0].primaryWindowCount).toBe(1)
    expect(teams[0].carriedForwardCount).toBe(0)
    expect(feishu[0].primaryWindowCount).toBe(1)
    expect(outbox.inclusionReceipts).toEqual([])
  })

  it('weekend 18:00 summaries still fire', () => {
    const outbox = reduce({ deltas: [], now: WEEKEND_DAILY })
    expect(itemsOf(outbox, 'teams', 'daily-summary')).toHaveLength(1)
    expect(itemsOf(outbox, 'feishu', 'daily-summary')).toHaveLength(1)
    expect(itemsOf(outbox, 'teams', 'daily-summary')[0].summaryDate).toBe('2026-08-15')
  })

  it('per-channel dedupe/uncertainty/retry', () => {
    const first = reduce({ deltas: [membershipDelta({ at: HOURLY })], now: DAILY })
    const again = reduce({ outbox: first, deltas: [membershipDelta({ at: HOURLY })], now: DAILY })
    expect(itemsOf(again, 'teams', 'daily-summary')).toHaveLength(1)
    expect(itemsOf(again, 'feishu', 'daily-summary')).toHaveLength(1)

    const uncertain = reduce({
      outbox: again,
      deltas: [{
        kind: 'delivery-receipt', channel: 'teams', summaryDate: '2026-08-12',
        status: 'uncertain', reason: 'timeout',
      }],
      now: DAILY,
    })
    const teams = itemsOf(uncertain, 'teams', 'daily-summary')[0]
    expect(teams.uncertainty).toMatchObject({ status: 'uncertain' })
    expect(teams.retry.eligible).toBe(true)
    expect(teams.attempts.length).toBeGreaterThan(0)
    expect(uncertain.inclusionReceipts).toEqual([])

    const failed = reduce({
      outbox: uncertain,
      deltas: [{
        kind: 'delivery-receipt', channel: 'feishu', summaryDate: '2026-08-12',
        status: 'failed', reason: 'http_503',
      }],
      now: DAILY,
    })
    const feishu = itemsOf(failed, 'feishu', 'daily-summary')[0]
    expect(feishu.retry.eligible).toBe(true)
    expect(feishu.attempts.length).toBeGreaterThan(0)
    expect(failed.inclusionReceipts).toEqual([])
  })

  it('post-18:00 carry-forward', () => {
    const late = reduce({
      deltas: [membershipDelta({ at: POST_18, actionId: 'act-3022' })],
      now: POST_18,
    })
    expect(late.unsummarizedActions.some((action) => action.actionId === 'act-3022')).toBe(true)
    expect(itemsOf(late, 'teams', 'hourly')).toHaveLength(1)
    expect(itemsOf(late, 'feishu')).toHaveLength(0)

    const nextDay = reduce({ outbox: late, deltas: [], now: NEXT_DAILY })
    const teams = itemsOf(nextDay, 'teams', 'daily-summary')[0]
    const feishu = itemsOf(nextDay, 'feishu', 'daily-summary')[0]
    expect(teams.primaryWindowCount).toBe(0)
    expect(teams.carriedForwardCount).toBe(1)
    expect(feishu.carriedForwardCount).toBe(1)
    expect(teams.primaryWindowCount).not.toBe(teams.carriedForwardCount)
  })

  it('inclusion only after confirmed receipt', () => {
    const pending = reduce({ deltas: [membershipDelta({ at: HOURLY })], now: DAILY })
    expect(pending.inclusionReceipts).toEqual([])
    expect(recordInclusionReceipt({
      actionId: 'act-3420', channel: 'teams', receipt: { status: 'pending' }, now: DAILY,
    })).toBeNull()

    const delivered = reduce({
      outbox: pending,
      deltas: [{
        kind: 'delivery-receipt', channel: 'teams', summaryDate: '2026-08-12', status: 'success',
      }],
      now: DAILY,
    })
    expect(delivered.inclusionReceipts).toEqual([
      expect.objectContaining({ actionId: 'act-3420', channel: 'teams', status: 'success' }),
    ])
    const leftover = delivered.unsummarizedActions.find((action) => action.actionId === 'act-3420')
    expect(leftover.includedBy).toEqual(['teams'])
    expect(itemsOf(delivered, 'feishu', 'daily-summary')[0].carriedForwardCount ?? 0).toBe(0)
    expect(delivered.inclusionReceipts.some((receipt) => receipt.channel === 'feishu')).toBe(false)

    const both = reduce({
      outbox: delivered,
      deltas: [{
        kind: 'delivery-receipt', channel: 'feishu', summaryDate: '2026-08-12', status: 'success',
      }],
      now: DAILY,
    })
    expect(both.inclusionReceipts).toEqual(expect.arrayContaining([
      expect.objectContaining({ actionId: 'act-3420', channel: 'teams' }),
      expect.objectContaining({ actionId: 'act-3420', channel: 'feishu' }),
    ]))
    expect(both.unsummarizedActions.find((action) => action.actionId === 'act-3420').includedBy)
      .toEqual(['teams', 'feishu'])
  })
})
