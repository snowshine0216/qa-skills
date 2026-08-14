import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import directory from '../../../config/operator-directory.json' with { type: 'json' }
import fixture from '../fixtures/hourly-daily-delivery.json' with { type: 'json' }
import { runCli } from '../../cli.mjs'
import { replayNotifications } from '../../lib/delivery/replay.mjs'
import { writeDeliveryReport } from '../../lib/delivery/report.mjs'
import { sha256 } from '../../lib/sha256.mjs'
import { countRoutineChannelNames } from '../../lib/operator/routine.mjs'
import { expectedOperators } from '../operator/fixtures.mjs'
import { expectedCampaignCounts } from './fixtures.mjs'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../../')
const FIXTURE = join(repoRoot, 'skills/customer-defect-triage/scripts/test/fixtures/hourly-daily-delivery.json')
const oid = 'a'.repeat(40)
const tree = 'b'.repeat(40)
const runtime = { currentCommit: () => oid, currentTree: () => tree }

const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))

const lateActionOf = (replayed) => replayed.outbox.unsummarizedActions.find((action) =>
  action.issueKey === 'BCDA-3402')

describe('replayNotifications', () => {
  it('replays hourly Teams and independent daily receipts without leaks or weekend gaps', async () => {
    const replayed = await replayNotifications({ fixture, directory })
    const late = lateActionOf(replayed)
    const daily = replayed.outbox.items.filter((item) => item.kind === 'daily-summary')
    const weekendDates = daily.filter((item) => fixture.weekendDates.includes(item.summaryDate))
      .map((item) => `${item.summaryDate}:${item.channel}`)
    const thursday = daily.filter((item) => item.summaryDate === '2026-08-13')

    expect(replayed.metrics).toMatchObject(expectedCampaignCounts)
    expect(replayed.duplicateLogicalDeliveryCount).toBe(0)
    expect(replayed.missingWeekendSummaryCount).toBe(0)
    expect(replayed.crossChannelReceiptLeakCount).toBe(0)
    expect(replayed.residualFindingCount).toBe(0)
    expect(weekendDates.sort()).toEqual([
      '2026-08-15:feishu', '2026-08-15:teams', '2026-08-16:feishu', '2026-08-16:teams',
    ])
    expect(thursday.every((item) => item.carriedForwardCount === 1)).toBe(true)
    expect(thursday.every((item) => item.primaryWindowCount === 0)).toBe(true)
    expect(late.includedBy).toEqual(['teams', 'feishu'])
    expect(replayed.outbox.inclusionReceipts.filter((receipt) =>
      receipt.actionId === late.actionId).map((receipt) => receipt.channel).sort()).toEqual(['feishu', 'teams'])
    expect(replayed.sent.every((entry) =>
      countRoutineChannelNames(entry.payload, directory) === 0)).toBe(true)
    expect(replayed.sent.every((entry) =>
      expectedOperators.every((row) => !JSON.stringify(entry.payload).includes(row.displayName)))).toBe(true)
    expect(replayed.sent.some((entry) =>
      entry.item.kind === 'daily-summary' && entry.payload.compact === true
      && entry.item.summaryDate === '2026-08-16')).toBe(true)
  })

  it('writes A6 result hashes of the replayed artifacts', async () => {
    const outputDir = await mkdtemp(join(tmpdir(), 'delivery-a6-'))
    const replayed = await replayNotifications({ fixture, directory })
    const report = await writeDeliveryReport({
      replayed, outputDir, commit: oid, tree,
    })
    const result = await readJson(join(outputDir, 'result.json'))
    const outboxBytes = await readFile(join(outputDir, 'delivery-outbox.json'), 'utf8')
    const inclusionBytes = await readFile(join(outputDir, 'inclusion-reconciliation.json'), 'utf8')

    expect(report).toMatchObject({
      schemaVersion: 'customer-defect-triage/notification-delivery-replay/v1',
      candidateCommit: oid,
      candidateTree: tree,
      status: 'green',
      residualFindingCount: 0,
      duplicateLogicalDeliveryCount: 0,
      missingWeekendSummaryCount: 0,
      crossChannelReceiptLeakCount: 0,
    })
    expect(result).toEqual(report)
    expect(result.metrics).toEqual(expect.any(Object))
    expect(result.deliveryOutboxSha256).toBe(sha256(outboxBytes))
    expect(result.inclusionReconciliationSha256).toBe(sha256(inclusionBytes))
    expect(result.deliveryOutboxSha256).toMatch(/^[a-f0-9]{64}$/)
    expect(JSON.stringify(result)).not.toMatch(/displayName|yaolli|xuyin|pchen/)
  })

  it('dispatches replay-notifications and requires fixture plus output-dir', async () => {
    const usage = await runCli(['replay-notifications'], runtime)
    const outputDir = await mkdtemp(join(tmpdir(), 'delivery-cli-'))
    const ran = await runCli([
      'replay-notifications', '--fixture', FIXTURE, '--output-dir', outputDir,
    ], runtime)
    const result = await readJson(join(outputDir, 'result.json'))

    expect(usage.exitCode).toBe(1)
    expect(usage.stderr).toMatch(/--fixture/)
    expect(ran.exitCode).toBe(0)
    expect(result.status).toBe('green')
    expect(result.duplicateLogicalDeliveryCount).toBe(0)
    expect(result.missingWeekendSummaryCount).toBe(0)
    expect(result.crossChannelReceiptLeakCount).toBe(0)
    expect(result.deliveryOutboxSha256).toMatch(/^[a-f0-9]{64}$/)
    expect(result.inclusionReconciliationSha256).toMatch(/^[a-f0-9]{64}$/)
  })
})
