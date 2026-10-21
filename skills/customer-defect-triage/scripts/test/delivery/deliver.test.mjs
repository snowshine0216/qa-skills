import { describe, expect, it } from 'vitest'
import directory from '../../../config/operator-directory.json' with { type: 'json' }
import mentionDirectory from '../../../config/teams-mention-directory.json' with { type: 'json' }
import { buildAdaptiveCardPayload } from '../../../../../lib/teams/client.mjs'
import { deliverOutboxItem } from '../../lib/delivery/deliver.mjs'
import { deriveMaterialDeltas } from '../../lib/notification/delta.mjs'
import { reduceOutboxState } from '../../lib/notification/outbox.mjs'
import { countRoutineChannelNames } from '../../lib/operator/routine.mjs'
import { expectedOperators } from '../operator/fixtures.mjs'
import { SAT_DAILY, SUN_DAILY, WED_DAILY, WED_HOURLY, WED_LATE, expectedCampaignCounts } from './fixtures.mjs'

const row = (overrides = {}) => ({
  issueKey: 'BCDA-3401',
  inTriage: true,
  category: 'Unscheduled · Needs human review',
  processedBy: [],
  lastMeaningfulProgressAt: WED_HOURLY,
  ...overrides,
})

const previous = { rows: [] }
const next = { rows: [row()], health: { status: 'ok' } }
const hourlyDelta = () => ({
  ...deriveMaterialDeltas({ previous, next })[0],
  at: WED_HOURLY,
})

const recorder = () => {
  const sent = []
  return {
    sent,
    clients: {
      postTeams: async (payload) => { sent.push({ channel: 'teams', payload }) },
      sendFeishu: async (payload) => { sent.push({ channel: 'feishu', payload }) },
    },
  }
}

const pendingHourly = () => reduceOutboxState({
  deltas: [hourlyDelta()], now: WED_HOURLY,
}).items.find((item) => item.kind === 'hourly')

const twoActionHour = () => {
  const prior = { rows: [], health: { status: 'ok' } }
  const after = {
    rows: [row(), row({ issueKey: 'BCDA-3402' })],
    health: { status: 'ok' },
  }
  const outbox = reduceOutboxState({
    deltas: deriveMaterialDeltas({ previous: prior, next: after })
      .map((delta) => ({ ...delta, at: WED_HOURLY })),
    now: WED_HOURLY,
  })
  return {
    previous: prior,
    next: after,
    items: outbox.items.filter((item) => item.kind === 'hourly'),
    actions: outbox.unsummarizedActions,
  }
}

const pendingDaily = (now = WED_DAILY) => reduceOutboxState({
  outbox: reduceOutboxState({ deltas: [hourlyDelta()], now: WED_HOURLY }),
  deltas: [], now,
})

describe('deliverOutboxItem', () => {
  it('sends hourly material deltas to Teams only', async () => {
    const { sent, clients } = recorder()
    const item = pendingHourly()
    const receipt = await deliverOutboxItem({
      item, previous, next, clients, now: WED_HOURLY,
    })
    expect(receipt).toMatchObject({
      kind: 'delivery-receipt', channel: 'teams', status: 'success', sent: true,
    })
    expect(sent).toHaveLength(1)
    expect(sent[0].channel).toBe('teams')
    expect(sent[0].payload.kind).toBe('routine')
    expect(sent.some((entry) => entry.channel === 'feishu')).toBe(false)
  })

  it('refuses hourly Feishu delivery', async () => {
    const { sent, clients } = recorder()
    const receipt = await deliverOutboxItem({
      item: { ...pendingHourly(), channel: 'feishu', dedupeKey: 'hourly:feishu:x' },
      previous, next, clients, now: WED_HOURLY,
    })
    expect(receipt).toMatchObject({ status: 'skipped', reason: 'hourly_teams_only', sent: false })
    expect(sent).toEqual([])
  })

  it('sends the same frozen daily story to Teams and Feishu including weekends', async () => {
    const story = { counts: expectedCampaignCounts, health: { status: 'ok' } }
    const weekday = pendingDaily()
    const { sent, clients } = recorder()
    const teamsItem = weekday.items.find((item) => item.kind === 'daily-summary' && item.channel === 'teams')
    const feishuItem = weekday.items.find((item) => item.kind === 'daily-summary' && item.channel === 'feishu')
    const teams = await deliverOutboxItem({
      item: teamsItem, story, health: story.health, clients, now: WED_DAILY,
    })
    const feishu = await deliverOutboxItem({
      item: feishuItem, story, health: story.health, clients, now: WED_DAILY,
    })
    expect(teams.status).toBe('success')
    expect(feishu.status).toBe('success')
    expect(sent.map((entry) => entry.channel).sort()).toEqual(['feishu', 'teams'])
    expect(sent[0].payload.counts).toEqual(sent[1].payload.counts)
    expect(sent[0].payload.summaryDate).toBe('2026-08-12')

    const weekend = pendingDaily(SAT_DAILY)
    const sat = weekend.items.find((item) => item.kind === 'daily-summary' && item.channel === 'teams')
    const satReceipt = await deliverOutboxItem({
      item: sat, story, health: story.health, clients, now: SAT_DAILY,
    })
    expect(sat.summaryDate).toBe('2026-08-15')
    expect(satReceipt.status).toBe('success')
  })

  it('sends a compact health summary on a no-delta day', async () => {
    const { sent, clients } = recorder()
    const empty = reduceOutboxState({ deltas: [], now: SUN_DAILY })
    const item = empty.items.find((entry) => entry.kind === 'daily-summary' && entry.channel === 'teams')
    const receipt = await deliverOutboxItem({
      item, story: { counts: expectedCampaignCounts, health: { status: 'ok' } },
      health: { status: 'ok' }, clients, now: SUN_DAILY,
    })
    expect(item.actionIds).toEqual([])
    expect(receipt.status).toBe('success')
    expect(sent[0].payload).toMatchObject({
      kind: 'daily-summary', compact: true, summaryDate: '2026-08-16',
      health: { status: 'ok' },
    })
  })

  it('omits operator names from routine payloads and records retryable uncertainty', async () => {
    const { sent, clients } = recorder()
    const hourly = await deliverOutboxItem({
      item: pendingHourly(), previous, next, clients, now: WED_HOURLY,
    })
    expect(hourly.status).toBe('success')
    expect(countRoutineChannelNames(sent[0].payload, directory)).toBe(0)
    expect(expectedOperators.every((row) => !JSON.stringify(sent[0].payload).includes(row.displayName))).toBe(true)

    const failing = {
      postTeams: async () => {
        throw Object.assign(new Error('timeout'), { type: 'SEND_FAILURE' })
      },
      sendFeishu: async () => {},
    }
    const uncertain = await deliverOutboxItem({
      item: pendingHourly(), previous, next, clients: failing, now: WED_HOURLY,
    })
    expect(uncertain).toMatchObject({ status: 'uncertain', sent: false })
    const retried = reduceOutboxState({
      outbox: reduceOutboxState({ deltas: [hourlyDelta()], now: WED_HOURLY }),
      deltas: [uncertain], now: WED_HOURLY,
    }).items[0]
    expect(retried.retry.eligible).toBe(true)
    expect(retried.uncertainty).toMatchObject({ status: 'uncertain' })
  })

  it('sends only the outbox item actionIds for each hourly item', async () => {
    const { sent, clients } = recorder()
    const { items, actions, previous: prior, next: after } = twoActionHour()
    expect(items).toHaveLength(2)
    const receipts = await Promise.all(items.map((item) => deliverOutboxItem({
      item, previous: prior, next: after, actions, clients, now: WED_HOURLY,
    })))
    expect(receipts.every((receipt) => receipt.status === 'success' && receipt.sent)).toBe(true)
    expect(sent.map((entry) => entry.payload.items.map((row) => row.actionId))).toEqual(
      items.map((item) => [...item.actionIds]),
    )
    const sentActionIds = sent.flatMap((entry) => entry.payload.items.map((row) => row.actionId))
    expect(sentActionIds).toHaveLength(2)
    expect(sentActionIds).toEqual([...new Set(sentActionIds)])
  })

  it('retries a pending hourly item from its actionIds after the snapshot moves', async () => {
    const { sent, clients } = recorder()
    const item = pendingHourly()
    const uncertain = await deliverOutboxItem({
      item, previous, next, clients: {
        postTeams: async () => {
          throw Object.assign(new Error('timeout'), { type: 'SEND_FAILURE' })
        },
        sendFeishu: async () => {},
      }, now: WED_HOURLY,
    })
    const retried = reduceOutboxState({
      outbox: reduceOutboxState({ deltas: [hourlyDelta()], now: WED_HOURLY }),
      deltas: [uncertain], now: WED_HOURLY,
    })
    const moved = {
      rows: [row({ issueKey: 'BCDA-9999', lastMeaningfulProgressAt: WED_LATE })],
      health: { status: 'ok' },
    }
    const receipt = await deliverOutboxItem({
      item: retried.items[0], previous: moved, next: moved,
      actions: retried.unsummarizedActions, clients, now: WED_LATE,
    })
    expect(retried.items[0].retry.eligible).toBe(true)
    expect(receipt).toMatchObject({ status: 'success', sent: true })
    expect(sent).toHaveLength(1)
    expect(sent[0].payload.items.map((row) => row.actionId)).toEqual([...item.actionIds])
  })

  it('does not resend an already delivered item', async () => {
    const { sent, clients } = recorder()
    const item = { ...pendingHourly(), status: 'delivered' }
    const receipt = await deliverOutboxItem({
      item, previous, next, clients, now: WED_HOURLY,
    })
    expect(receipt).toMatchObject({ status: 'success', reason: 'already_delivered', sent: false })
    expect(sent).toEqual([])
  })

  const mentionApproval = { decision: 'approved', version: mentionDirectory.version }

  const attentionRow = (overrides = {}) => row({
    issueKey: 'BCFR-6150',
    summary: 'Library Applications crash on open',
    unscheduled: true,
    needsAttention: true,
    currentAssignee: { accountId: 'css-1', displayName: 'Xiaoning Cui' },
    ...overrides,
  })

  const pendingAttention = (nextSnap) => {
    const deltas = deriveMaterialDeltas({
      previous: { rows: [attentionRow({ needsAttention: false })] },
      next: nextSnap,
    }).filter((delta) => delta.kind === 'attention-entry').map((delta) => ({ ...delta, at: WED_HOURLY }))
    return {
      item: reduceOutboxState({ deltas, now: WED_HOURLY }).items.find((entry) => entry.kind === 'attention-entry'),
      deltas,
    }
  }

  it('posts attention-entry via postAdaptiveCard with CSS-lead mentions', async () => {
    const posted = []
    const nextSnap = {
      rows: [attentionRow()],
      jiraBaseUrl: 'https://strategyagile.atlassian.net',
      health: { status: 'ok' },
    }
    const { item } = pendingAttention(nextSnap)
    const receipt = await deliverOutboxItem({
      item,
      previous: { rows: [attentionRow({ needsAttention: false })] },
      next: nextSnap,
      clients: {
        postTeams: async () => { throw new Error('hourly postTeams must not run') },
        postAdaptiveCard: async (url, body, actions, mentions) => {
          posted.push({ url, body, actions, mentions, payload: buildAdaptiveCardPayload(body, actions, mentions) })
        },
      },
      mentionDirectory,
      mentionApproval,
      now: WED_HOURLY,
      env: { TEAMS_WEBHOOK_URL: 'https://example.webhook.office.com/test' },
    })
    expect(receipt).toMatchObject({ status: 'success', sent: true })
    expect(posted).toHaveLength(1)
    expect(posted[0].actions).toEqual([])
    expect(JSON.stringify(posted[0].payload.attachments[0].content.msteams.entities))
      .toContain('yaolli@microstrategy.com')
  })

  it('withholds a mapped-project card when its required lead is absent from the directory', async () => {
    const posted = []
    const entries = mentionDirectory.entries.filter((entry) => entry.displayName !== 'yaolli')
    const partial = { ...mentionDirectory, version: mentionDirectory.version, entries }
    const nextSnap = { rows: [attentionRow()], health: { status: 'ok' } }
    const { item } = pendingAttention(nextSnap)
    const receipt = await deliverOutboxItem({
      item, next: nextSnap,
      clients: {
        postAdaptiveCard: async (url, body, actions, mentions) => {
          posted.push({ mentions, payload: buildAdaptiveCardPayload(body, actions, mentions) })
        },
      },
      mentionDirectory: partial,
      mentionApproval: { decision: 'approved', version: partial.version },
      now: WED_HOURLY,
      env: { TEAMS_WEBHOOK_URL: 'https://example.webhook.office.com/test' },
    })
    expect(receipt).toMatchObject({
      status: 'failed', reason: 'required_project_lead_unavailable', sent: false,
    })
    expect(JSON.stringify(receipt.payload)).toContain('Required project lead mention unavailable')
    expect(posted).toEqual([])
  })

  it('skips attention-entry send when the webhook is unset and no client is injected', async () => {
    const nextSnap = { rows: [attentionRow()], health: { status: 'ok' } }
    const { item } = pendingAttention(nextSnap)
    const receipt = await deliverOutboxItem({
      item, next: nextSnap, clients: {}, mentionDirectory, mentionApproval,
      now: WED_HOURLY, env: {},
    })
    expect(receipt).toMatchObject({ status: 'skipped', reason: 'missing_webhook', sent: false })
  })
})

