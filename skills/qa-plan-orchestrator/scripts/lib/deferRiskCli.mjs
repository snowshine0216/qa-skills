#!/usr/bin/env node
// CLI entry point for the --defer-risk verb. Kept as its own tiny entry rather
// than a branch inside runPhase.mjs: a deferral touches no phase, consumes no
// attempt, and must be runnable against a parked run without re-entering the
// pipeline.
import { isMainModule } from '../../../../lib/isMainModule.mjs'
import { nowIso } from '../../../../lib/json-io.mjs'
import { applyRiskDeferral, parseDeferRiskArgs } from './risk/deferRisk.mjs'

export async function runDeferRiskCli(argv, { featureId, runDir } = {}) {
  const parsed = parseDeferRiskArgs(argv)
  if (!parsed) {
    console.error('Error: --defer-risk is required')
    return 1
  }
  if (parsed.error) {
    console.error(`Error: ${parsed.error}`)
    return 1
  }
  const entry = await applyRiskDeferral({ featureId, runDir, ...parsed, nowIso: nowIso() })
  console.log(
    `RISK_DEFERRED: ${parsed.riskId} -> ${entry.risk_id}\n`
    + `  approved by ${entry.approved_by} as ${entry.approval_role} at ${entry.approved_at}\n`
    + `  reason: ${entry.reason}\n`
    + '  Re-run phase 3 (--resume) to re-validate the ledger with this deferral in place.'
  )
  return 0
}

async function main() {
  const [featureId, runDir, ...rest] = process.argv.slice(2)
  if (!featureId || !runDir) {
    console.error('Usage: deferRiskCli.mjs <ISSUE_KEY> <RUN_DIR> --defer-risk <RISK_ID> --reason <text> --approved-by <name> --approval-role <role> [--estimated-cost <text>]')
    process.exit(1)
  }
  try {
    process.exit(await runDeferRiskCli(rest, { featureId, runDir }))
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
}
if (isMainModule(import.meta.url)) main()
