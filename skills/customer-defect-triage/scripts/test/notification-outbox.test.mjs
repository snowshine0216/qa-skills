import { describe, expect, it } from 'vitest'
import directory from '../../config/operator-directory.json' with { type: 'json' }
import { buildDeliveryPayload } from '../lib/delivery/payload.mjs'
import { deriveMaterialDeltas } from '../lib/notification/delta.mjs'
import { recordInclusionReceipt } from '../lib/notification/inclusion.mjs'
import { reduceOutboxState } from '../lib/notification/outbox.mjs'
import { countRoutineChannelNames } from '../lib/operator/routine.mjs'

const TZ = 'Asia/Shanghai'
const HOURLY = '2026-08-12T03:00:00.000Z'
const HOURLY2 = '2026-08-12T04:00:00.000Z'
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
    const lateDelta = membershipDelta({ at: POST_18 })
    const late = reduce({ deltas: [lateDelta], now: POST_18 })
    expect(late.unsummarizedActions.some((action) => action.actionId === lateDelta.actionId)).toBe(true)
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
    const enter = membershipDelta({ at: HOURLY })
    const pending = reduce({ deltas: [enter], now: DAILY })
    expect(pending.inclusionReceipts).toEqual([])
    expect(recordInclusionReceipt({
      actionId: enter.actionId, channel: 'teams', receipt: { status: 'pending' }, now: DAILY,
    })).toBeNull()

    const delivered = reduce({
      outbox: pending,
      deltas: [{
        kind: 'delivery-receipt', channel: 'teams', summaryDate: '2026-08-12', status: 'success',
      }],
      now: DAILY,
    })
    expect(delivered.inclusionReceipts).toEqual([
      expect.objectContaining({ actionId: enter.actionId, channel: 'teams', status: 'success' }),
    ])
    const leftover = delivered.unsummarizedActions.find((action) => action.actionId === enter.actionId)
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
      expect.objectContaining({ actionId: enter.actionId, channel: 'teams' }),
      expect.objectContaining({ actionId: enter.actionId, channel: 'feishu' }),
    ]))
    expect(both.unsummarizedActions.find((action) => action.actionId === enter.actionId).includedBy)
      .toEqual(['teams', 'feishu'])
  })

  it('enter then exit', () => {
    const entered = row({ issueKey: 'BCDA-1', generationId: 'gen-1', enteredAt: HOURLY })
    const enter = {
      ...deriveMaterialDeltas({ previous: { rows: [] }, next: { rows: [entered] } })[0],
      at: HOURLY,
    }
    const exit = {
      ...deriveMaterialDeltas({
        previous: { rows: [entered] },
        next: { rows: [{ ...entered, inTriage: false, exitedAt: HOURLY2 }] },
      })[0],
      at: HOURLY2,
    }
    const afterEnter = reduce({ deltas: [enter], now: HOURLY })
    const afterExit = reduce({ outbox: afterEnter, deltas: [exit], now: HOURLY2 })
    expect(enter.actionId).not.toBe(exit.actionId)
    expect(afterExit.unsummarizedActions.map((action) => action.actionId))
      .toEqual([enter.actionId, exit.actionId])
    expect(itemsOf(afterExit, 'teams', 'hourly')).toHaveLength(2)
  })

  it('included membership then later re-entry', () => {
    const first = row({ issueKey: 'BCDA-1', generationId: 'gen-1', enteredAt: HOURLY })
    const enter = {
      ...deriveMaterialDeltas({ previous: { rows: [] }, next: { rows: [first] } })[0],
      at: HOURLY,
    }
    const included = reduce({
      outbox: reduce({ deltas: [enter], now: DAILY }),
      deltas: [
        { kind: 'delivery-receipt', channel: 'teams', summaryDate: '2026-08-12', status: 'success' },
        { kind: 'delivery-receipt', channel: 'feishu', summaryDate: '2026-08-12', status: 'success' },
      ],
      now: DAILY,
    })
    const reenter = {
      ...deriveMaterialDeltas({
        previous: { rows: [{ ...first, inTriage: false, exitedAt: HOURLY2 }] },
        next: { rows: [row({
          issueKey: 'BCDA-1', generationId: 'gen-2', enteredAt: NEXT_DAILY, inTriage: true,
        })] },
      })[0],
      at: NEXT_DAILY,
    }
    const after = reduce({ outbox: included, deltas: [reenter], now: '2026-08-13T03:00:00.000Z' })
    expect(reenter.actionId).not.toBe(enter.actionId)
    expect(after.unsummarizedActions.map((action) => action.actionId))
      .toEqual(expect.arrayContaining([enter.actionId, reenter.actionId]))
    expect(itemsOf(after, 'teams', 'hourly').map((item) => item.actionIds[0]))
      .toEqual(expect.arrayContaining([enter.actionId, reenter.actionId]))
  })

  it('attention-entry is Teams-only and not duplicated onto Feishu', () => {
    const enter = {
      ...deriveMaterialDeltas({
        previous: { rows: [row({ needsAttention: false })] },
        next: { rows: [row({ needsAttention: true })] },
      }).find((delta) => delta.kind === 'attention-entry'),
      at: HOURLY,
    }
    const outbox = reduce({ deltas: [enter], now: HOURLY })
    const teams = itemsOf(outbox, 'teams', 'attention-entry')
    expect(enter.kind).toBe('attention-entry')
    expect(teams).toHaveLength(1)
    expect(teams[0].dedupeKey).toBe(`attention-entry:teams:${enter.actionId}`)
    expect(teams[0].actionIds).toEqual([enter.actionId])
    expect(itemsOf(outbox, 'feishu')).toHaveLength(0)
    expect(itemsOf(outbox, 'teams', 'hourly')).toHaveLength(0)
  })

  it('keeps routine hourly payloads Teams-only and name-free', () => {
    const membership = membershipDelta()
    const outbox = reduce({ deltas: [membership], now: HOURLY })
    const item = itemsOf(outbox, 'teams', 'hourly')[0]
    const payload = buildDeliveryPayload({
      item,
      previous: { rows: [] },
      next: { rows: [row({ proposedQePOC: { accountId: 'qe-1', displayName: 'sxiong' } })] },
      actions: outbox.unsummarizedActions,
    })
    expect(item.channel).toBe('teams')
    expect(itemsOf(outbox, 'feishu', 'hourly')).toHaveLength(0)
    expect(countRoutineChannelNames(payload, directory)).toBe(0)
    expect(JSON.stringify(payload)).not.toContain('sxiong')
  })

  it('second progress change', () => {
    const open = row({ issueKey: 'BCDA-1', status: 'Open', lastMeaningfulProgressAt: HOURLY })
    const first = {
      ...deriveMaterialDeltas({
        previous: { rows: [open] },
        next: { rows: [{ ...open, status: 'In Progress', lastMeaningfulProgressAt: HOURLY2 }] },
      })[0],
      at: HOURLY2,
    }
    const second = {
      ...deriveMaterialDeltas({
        previous: { rows: [{ ...open, status: 'In Progress', lastMeaningfulProgressAt: HOURLY2 }] },
        next: { rows: [{ ...open, status: 'Resolved', lastMeaningfulProgressAt: DAILY }] },
      })[0],
      at: DAILY,
    }
    const after = reduce({
      outbox: reduce({ deltas: [first], now: HOURLY2 }),
      deltas: [second],
      now: '2026-08-12T05:00:00.000Z',
    })
    expect(first.kind).toBe('progress')
    expect(second.kind).toBe('progress')
    expect(first.actionId).not.toBe(second.actionId)
    expect(after.unsummarizedActions.map((action) => action.actionId))
      .toEqual([first.actionId, second.actionId])
    expect(itemsOf(after, 'teams', 'hourly')).toHaveLength(2)
  })
})
