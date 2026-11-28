// The one-line body for a run result (executeRun / continueFrom*), shared by `run` and by
// `resume` from gathered, extracted or decided-by-rules. A rendered run gets its canonical report verified and
// its handoff here (handoffStep.mjs: exit 2 on a checksum mismatch, the run then stays rendered;
// otherwise rendered → handed-off).
import { publishAndHandOff } from './handoffStep.mjs'

/**
 * @param {{ runDir, profile, env, home, clock, afterStateSaved? }} ctx
 * @param {{ run?, report?, invalid?, envError?, renderErrors?, judgment?, spawnManifest?, resume? }} result
 * @param {object} where the command's location fields ({ command, runDir, runId, state, … })
 */
export const resultBody = async (ctx, result, where) => {
  const at = { ...where, state: result.run?.state ?? where.state }
  if (result.invalid) return { exitCode: 1, error: 'INVALID_RUN_FILES', errors: result.invalid, ...at }
  if (result.envError) return { exitCode: 2, error: 'ENVIRONMENT', message: result.envError, ...at }
  if (result.renderErrors) return { exitCode: 1, error: 'RENDER_FAILED', errors: result.renderErrors, ...at, ...result.report }
  if (result.spawnManifest) {
    return { exitCode: 0, ...at, ...result.report, judgment: result.judgment, spawnManifest: result.spawnManifest, resume: result.resume }
  }
  const h = await publishAndHandOff(ctx, result.run)
  return { exitCode: 0, ...at, state: h.run.state, ...result.report, ...h.body }
}
