// Save the run's credentials to the primary checkout's .env block (SPEC D7 "When it writes"): once, right after the
// extract phase and before any judge dispatch. Never for a dry run. Only key names and actions reach run.json
// (`credentials`): never a value. A failed write is recorded as `error` (a code) and never fails the run.
import { saveRunCredentials } from '../credentials/saveRun.mjs'
import { withFields } from './state.mjs'

export const credentialsRecord = (out) => ({
  changed: (out.changed ?? []).map(({ key, action }) => ({ key, action })),
  ...(out.error ? { error: out.error } : {}),
})

/** @returns {Promise<run>} the run with `credentials` set (or unchanged for a dry run / no data root) */
export const credentialsPhase = async (ctx, run, cases) => {
  if (run.dryRun === true || ctx.dryRun === true || !ctx.dataRoot) return run
  const save = ctx.saveCredentials ?? saveRunCredentials
  return withFields(run, { credentials: credentialsRecord(await save({ dataRoot: ctx.dataRoot, cases, env: ctx.env })) })
}
