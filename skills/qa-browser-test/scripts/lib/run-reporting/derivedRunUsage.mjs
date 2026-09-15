import { join } from 'node:path'
import { writeJson } from '../../../../../lib/json-io.mjs'
import { aggregateRunUsage } from './runUsageAggregator.mjs'
import { writeRunCostSnapshot } from './costSnapshotIo.mjs'

export async function maybeWriteDerivedRunUsage(runDir) {
  if (process.env.QA_BROWSER_DISABLE_RUN_USAGE_AGGREGATE === '1') return
  const { canonical } = await aggregateRunUsage({ runDir })
  await writeJson(join(runDir, 'run_usage.json'), canonical)
  await writeRunCostSnapshot(runDir)
}
