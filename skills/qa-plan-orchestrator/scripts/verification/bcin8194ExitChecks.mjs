import { evidenceChecks } from './bcin8194ExitEvidence.mjs'
import { planChecks } from './bcin8194ExitPlan.mjs'
import { reportChecks } from './bcin8194ExitReport.mjs'
import { traceChecks } from './bcin8194ExitTrace.mjs'

export function verifyBcin8194Snapshot(snapshot, { only = null } = {}) {
  const checks = [
    ...evidenceChecks(snapshot),
    ...reportChecks(snapshot),
    ...traceChecks(snapshot),
    ...planChecks(snapshot),
  ].filter((row) => only === null || row.id === only)
  return { checks, failures: checks.filter((row) => !row.ok) }
}
