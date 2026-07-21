// Item 5.5: notify.mjs's notifyTeams/notifyFeishu accept an explicit
// pendingReview param (read ONCE by phase 7, never re-derived here) and pass
// it through into both card builders, so the dedicated warning element
// reaches the actual outbound payload. Mocks only the true I/O boundary — the
// Teams/Feishu HTTP client modules — never the card builders themselves, so
// this proves the REAL buildQaPlanCard/buildQaPlanFeishuCardFromRunDir output
// is what gets sent.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const postAdaptiveCard = vi.fn(async () => ({ ok: true }))
const sendInteractiveCard = vi.fn(async () => ({ ok: true }))
const createFeishuClient = vi.fn(() => ({}))

vi.mock('../../../../../lib/teams/client.mjs', () => ({ postAdaptiveCard }))
vi.mock('../../../../../lib/feishu/client.mjs', () => ({ createFeishuClient, sendInteractiveCard }))

const PENDING = { slug: 'capability-matrix-advanced-sort-a1b2c3d4', path: 'knowledge/domain/capability-matrix-advanced-sort-a1b2c3d4.md' }
const FEATURE_ID = 'BCIN-8337'

describe('notify.mjs — pendingReview threaded into both notification cards (Item 5.5)', () => {
  let runDir
  let prevEnv

  beforeEach(() => {
    postAdaptiveCard.mockClear()
    sendInteractiveCard.mockClear()
    runDir = mkdtempSync(join(tmpdir(), 'notify-pending-review-'))
    prevEnv = {
      TEAMS_WEBHOOK_URL: process.env.TEAMS_WEBHOOK_URL,
      FEISHU_APP_ID: process.env.FEISHU_APP_ID,
      FEISHU_APP_SECRET: process.env.FEISHU_APP_SECRET,
      FEISHU_CHAT_ID: process.env.FEISHU_CHAT_ID,
    }
    process.env.TEAMS_WEBHOOK_URL = 'https://example.com/webhook'
    process.env.FEISHU_APP_ID = 'test-app-id'
    process.env.FEISHU_APP_SECRET = 'test-app-secret'
    process.env.FEISHU_CHAT_ID = 'test-chat-id'
  })

  afterEach(() => {
    rmSync(runDir, { recursive: true, force: true })
    for (const [key, value] of Object.entries(prevEnv)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  })

  it('notifyTeams passes pendingReview into buildQaPlanCard so the outbound Adaptive Card body carries the dedicated warning element', async () => {
    const { notifyTeams } = await import('../../lib/notify/notify.mjs')
    const summaryFile = join(runDir, 'nonexistent-summary.md')
    await notifyTeams(FEATURE_ID, summaryFile, '', false, PENDING)

    expect(postAdaptiveCard).toHaveBeenCalledTimes(1)
    const [, body] = postAdaptiveCard.mock.calls[0]
    const bodyText = JSON.stringify(body)
    expect(bodyText).toContain(PENDING.slug)
    expect(bodyText).toContain('UNREVIEWED draft')
  })

  it('notifyTeams sends no pending-review content when pendingReview is omitted (backward compatible)', async () => {
    const { notifyTeams } = await import('../../lib/notify/notify.mjs')
    const summaryFile = join(runDir, 'nonexistent-summary.md')
    await notifyTeams(FEATURE_ID, summaryFile, '', false)

    expect(postAdaptiveCard).toHaveBeenCalledTimes(1)
    const [, body] = postAdaptiveCard.mock.calls[0]
    expect(JSON.stringify(body)).not.toContain('UNREVIEWED draft')
  })

  it('notifyFeishu passes pendingReview into buildQaPlanFeishuCardFromRunDir so the outbound card carries the dedicated warning element', async () => {
    const { notifyFeishu } = await import('../../lib/notify/notify.mjs')
    await notifyFeishu(FEATURE_ID, runDir, false, PENDING)

    expect(sendInteractiveCard).toHaveBeenCalledTimes(1)
    const [, , card] = sendInteractiveCard.mock.calls[0]
    const cardText = JSON.stringify(card)
    expect(cardText).toContain(PENDING.slug)
    expect(cardText).toContain('UNREVIEWED draft')
  })
})
