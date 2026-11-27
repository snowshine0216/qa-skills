// `run.sh metrics backfill [--pipeline <id>] [--since YYYY-MM-DD]` (SPEC D4) and
// `run.sh metrics session --file <json> --letter <A|B|C|D> --run-id <id> [--case <caseKey>]` (SPEC-areview-scheduled).
// Exit 0 ok · 1 usage. The data root is the primary checkout (QA_SKILLS_MAIN_ROOT overrides); only <run>/metrics/ is written.
import { backfill, BACKFILL_USAGE, parseBackfillArgs } from '../metrics/backfill.mjs'
import { parseSessionArgs, recordSession, SESSION_USAGE } from '../metrics/sessionIo.mjs'
import { dataRootOf } from '../runstate/dataRoot.mjs'

export const METRICS_USAGE = `${BACKFILL_USAGE} | ${SESSION_USAGE}`

const usageError = (errors, usage) => ({ exitCode: 1, command: 'metrics', error: 'USAGE', errors, usage })

const sessionCommand = async (argv, deps) => {
  const parsed = parseSessionArgs(argv)
  if (!parsed.ok) return usageError(parsed.errors, SESSION_USAGE)
  const env = deps.env ?? process.env
  return recordSession({ dataRoot: dataRootOf(env), now: (deps.now ?? (() => new Date()))(), args: parsed.args })
}

export const metricsCommand = async (argv, deps = {}) => {
  if (argv[0] === 'session') return sessionCommand(argv, deps)
  const parsed = parseBackfillArgs(argv)
  if (!parsed.ok) return usageError(parsed.errors, BACKFILL_USAGE)
  const env = deps.env ?? process.env
  const summary = await backfill({ dataRoot: dataRootOf(env), env, now: (deps.now ?? (() => new Date()))(), args: parsed.args })
  return { exitCode: 0, command: 'metrics backfill', ...summary }
}
