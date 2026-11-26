// `run.sh metrics backfill [--pipeline <id>] [--since YYYY-MM-DD]` (SPEC D4). Exit 0 ok · 1 usage.
// The data root is the primary checkout (QA_SKILLS_MAIN_ROOT overrides); only <run>/metrics/ is written.
import { backfill, BACKFILL_USAGE, parseBackfillArgs } from '../metrics/backfill.mjs'
import { dataRootOf } from '../runstate/dataRoot.mjs'

export { BACKFILL_USAGE as METRICS_USAGE }

export const metricsCommand = async (argv, deps = {}) => {
  const parsed = parseBackfillArgs(argv)
  if (!parsed.ok) return { exitCode: 1, command: 'metrics', error: 'USAGE', errors: parsed.errors, usage: BACKFILL_USAGE }
  const env = deps.env ?? process.env
  const summary = await backfill({ dataRoot: dataRootOf(env), env, now: (deps.now ?? (() => new Date()))(), args: parsed.args })
  return { exitCode: 0, command: 'metrics backfill', ...summary }
}
