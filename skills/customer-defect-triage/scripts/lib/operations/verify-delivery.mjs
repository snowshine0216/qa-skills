import { join } from 'node:path'
import { replayNotifications } from '../delivery/replay.mjs'
import { required, usage } from '../stage4/options.mjs'
import { loadJson, writeJson } from '../stage4/persist.mjs'
import { gateResult } from '../stage4/result.mjs'
import { SHANGHAI_TZ } from './schedule.mjs'

const SCHEMA = 'customer-defect-triage/production-delivery-verification/v1'

const missingHourly = (replayed, fixture) => {
  const sent = (replayed.sent ?? []).filter((entry) =>
    entry.item.kind === 'hourly' && entry.item.channel === 'teams' && entry.receipt.status === 'success')
  return Math.max(0, (fixture.expectedHourlyWindows ?? []).length - sent.length)
}

const missingDaily = (replayed, fixture) => {
  const items = (replayed.outbox?.items ?? []).filter((item) =>
    item.kind === 'daily-summary' && item.status === 'delivered')
  return (fixture.expectedDailySummaries ?? []).filter((expected) =>
    !items.some((item) => item.summaryDate === expected.summaryDate && item.channel === expected.channel)).length
}

const weekendCarry = (replayed, fixture) => {
  const dates = fixture.weekendDates ?? []
  const daily = (replayed.outbox?.items ?? []).filter((item) => item.kind === 'daily-summary')
  const weekendPresent = dates.every((date) =>
    ['teams', 'feishu'].every((channel) =>
      daily.some((item) => item.summaryDate === date && item.channel === channel && item.status === 'delivered')))
  const carry = daily.filter((item) => dates.includes(item.summaryDate) && item.carriedForwardCount > 0)
  return weekendPresent && carry.length > 0
}

export const runVerifyProductionDelivery = async (args, runtime) => {
  const options = required(args, [
    '--fixture', '--timezone', '--output-dir',
  ], 'verify-production-delivery requires --fixture --timezone Asia/Shanghai --output-dir')
  if (options['--timezone'] !== SHANGHAI_TZ) throw usage('verify-production-delivery requires --timezone Asia/Shanghai')
  const fixture = await loadJson(runtime, options['--fixture'], 'Delivery calendar')
  const replayed = await replayNotifications({ fixture })
  const missingHourlyWindowCount = missingHourly(replayed, fixture)
  const missingDailyChannelSummaryCount = missingDaily(replayed, fixture)
  const weekendCarryForwardReconciled = weekendCarry(replayed, fixture)
  const residual = missingHourlyWindowCount + missingDailyChannelSummaryCount
    + replayed.duplicateLogicalDeliveryCount + Number(!weekendCarryForwardReconciled)
  const document = gateResult(
    runtime.currentCommit(), runtime.currentTree(), SCHEMA, {
      missingHourlyWindowCount,
      missingDailyChannelSummaryCount,
      duplicateLogicalDeliveryCount: replayed.duplicateLogicalDeliveryCount,
      weekendCarryForwardReconciled,
      status: residual === 0 ? 'green' : 'red',
      residualFindingCount: residual,
      metrics: replayed.metrics,
    },
  )
  const path = join(options['--output-dir'], 'result.json')
  await writeJson(path, document)
  return { path, document }
}
