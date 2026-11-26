// The one call every end step makes (SPEC D4): write the run's metrics, return warnings, never throw.
// `afterEnd(ctx, body)` helpers add the warnings to run.json and the command line like a stamp warning.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { runFolderOf } from '../../../../../lib/qa-review/dataRoot.mjs'
import { runIdOfCaseId } from '../../../../../lib/qa-review/index.mjs'
import { saveWarnings, withWarnings } from '../runstate/stamps.mjs'
import { writeRunMetrics } from './writeIo.mjs'

/** @returns {Promise<string[]>} warnings (`metrics: <reason>`) */
export const metricsWarnings = async ({ runDir, dataRoot, env, now }) => {
  const out = await writeRunMetrics({ runDir, dataRoot, env, now: now?.() ?? new Date() })
  return out.warnings
}

/** Handed-off, not a no-op resume: the run's own end step (run / resume). */
export const withMetricsIfHandedOff = (ctx, body) => (body.state === 'handed-off' && !body.noop ? withMetrics(ctx, body) : body)

/** Writes the metrics, saves any warnings to run.json and adds them to the command body. */
export const withMetrics = async (ctx, body) => {
  const warnings = await metricsWarnings({ runDir: ctx.runDir, dataRoot: ctx.dataRoot, env: ctx.env, now: ctx.clock ?? ctx.now })
  if (warnings.length === 0) return body
  await saveWarnings(ctx.runDir, warnings).catch(() => {})
  return withWarnings(body, warnings)
}

const uniq = (list) => [...new Set(list)]

/** Pure: the existing run folders of the calls (caseIds) an event settled. */
export const runDirsOfCases = (dataRoot, caseIds) => uniq(caseIds.map((id) => runFolderOf(dataRoot, runIdOfCaseId(id))).filter((d) => d !== null && existsSync(join(d, 'run.json'))))

/**
 * A settling event landed (hand verdict, `outcome add`, jira-linked, fix-opened, clearance): rewrite the metrics of
 * every run holding a settled call. Returns warnings; never throws.
 */
export const metricsForSettled = async ({ dataRoot, env, now }, caseIds) => {
  const dirs = runDirsOfCases(dataRoot, caseIds.filter(Boolean))
  const out = await Promise.all(dirs.map((runDir) => metricsWarnings({ runDir, dataRoot, env, now })))
  return out.flat()
}
