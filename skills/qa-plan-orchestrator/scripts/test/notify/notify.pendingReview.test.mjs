// Item 5.5: notify.mjs's notifyTeams/notifyFeishu accept an explicit
// pendingReview param (read ONCE by phase 7, never re-derived here) and pass
// it through into both card builders, so the dedicated warning element
// reaches the actual outbound payload. Mocks only the true I/O boundary — the
// Teams/Feishu HTTP client modules — never the card builders themselves, so
// this proves the REAL buildQaPlanCard/buildQaPlanFeishuCardFromRunDir output
// is what gets sent.
// Stage 6 phase-7 notification_pending seed lives in notify.warnFindings.test.mjs.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderFindings } from '../../lib/changeImpact/renderFindings.mjs'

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
    writeFileSync(join(runDir, 'qa_plan_final.md'), renderFindings([]))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify({ generator: 'simplified' }))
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

  it('notifyFeishu throws on an unparseable Change-impact findings table and does not send', async () => {
    writeFileSync(join(runDir, 'qa_plan_final.md'), '## Change-impact findings\n\n| nope |\n')
    const { notifyFeishu } = await import('../../lib/notify/notify.mjs')
    await expect(notifyFeishu(FEATURE_ID, runDir, false)).rejects.toThrow(
      'Change-impact findings table missing or unparseable after promote',
    )
    expect(sendInteractiveCard).not.toHaveBeenCalled()
  })

  it('notifyTeams with runDir throws on an unparseable simplified table', async () => {
    writeFileSync(join(runDir, 'qa_plan_final.md'), '## Change-impact findings\n\n| nope |\n')
    const { notifyTeams } = await import('../../lib/notify/notify.mjs')
    await expect(notifyTeams(FEATURE_ID, join(runDir, 'missing.md'), '', false, null, runDir))
      .rejects.toThrow('Change-impact findings table missing or unparseable after promote')
    expect(postAdaptiveCard).not.toHaveBeenCalled()
  })

  it('notifyFeishu and notifyTeams list the same warn atoms and omit covered-open and block', async () => {
    writeFileSync(join(runDir, 'qa_plan_final.md'), renderFindings([
      {
        change_id: 'PR-1000',
        kind: 'unbound-oracle',
        subject: 'covered-open subject',
        mint: 'regression_oracle',
        state: 'open',
        status: 'covered',
        covers: '—',
        reason: '—',
      },
      {
        change_id: 'PR-9999',
        kind: 'named-coordinate-drop',
        subject: 'Library-Report/authoring',
        mint: 'surfaces',
        state: 'open',
        status: 'warn',
        covers: '—',
        reason: 'unmet',
      },
      {
        change_id: 'PR-2000',
        kind: 'named-coordinate-drop',
        subject: 'block subject',
        mint: 'surfaces',
        state: 'merged',
        status: 'block',
        covers: '—',
        reason: 'stand-in-oracle',
      },
      {
        change_id: 'PR-9999',
        kind: 'unexercised-fallback',
        subject: 'pause mode still returns before that branch',
        mint: 'fallbacks',
        state: 'open',
        status: 'warn',
        covers: '—',
        reason: 'unmet',
      },
    ]))
    const { notifyFeishu, notifyTeams } = await import('../../lib/notify/notify.mjs')
    await notifyFeishu(FEATURE_ID, runDir, false)
    await notifyTeams(FEATURE_ID, join(runDir, 'missing.md'), '', false, null, runDir)

    expect(sendInteractiveCard).toHaveBeenCalledTimes(1)
    expect(postAdaptiveCard).toHaveBeenCalledTimes(1)
    const feishuText = JSON.stringify(sendInteractiveCard.mock.calls[0][2])
    const teamsText = JSON.stringify(postAdaptiveCard.mock.calls[0][1])
    for (const payload of [feishuText, teamsText]) {
      expect(payload).toContain('2 unmet on open PRs')
      expect(payload).toContain('PR-9999 · named-coordinate-drop · Library-Report/authoring')
      expect(payload).toContain('PR-9999 · unexercised-fallback · pause mode still returns before that branch')
      expect(payload).not.toContain('covered-open subject')
      expect(payload).not.toContain('block subject')
    }
  })

  it('refine.mjs does not mention notifyFeishu/notifyTeams and does not import ../notify/', () => {
    const source = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../../lib/refine.mjs'),
      'utf8',
    )
    expect(source).not.toMatch(/notifyFeishu|notifyTeams/)
    expect(source).not.toMatch(/from ['"]\.\.\/notify\//)
  })
})
