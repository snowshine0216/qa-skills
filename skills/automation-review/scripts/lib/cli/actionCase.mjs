// The case an action verb acts on, with its action indicators as the report shows them (SPEC-actions F4 / F5):
// `run.sh file` (ticket) and `run.sh fix-record` (fix) read it the same way. A case of another run, or an
// unreadable approvals / outcomes registry (read as empty it could hide a filed ticket or an open PR), is a
// refusal body; otherwise { kase, inputs }.
import { readActionInputs } from '../actions/inputsIo.mjs'
import { withIndicators } from '../actions/indicators.mjs'
import { withHandChecks } from '../render/handCheck.mjs'
import { readCases } from '../runstate/runFiles.mjs'

/** ctx: { runDir, dataRoot, profile }; @returns {Promise<{ kase, inputs } | { error }>} */
export const indicatedCase = async (ctx, run, caseId) => {
  const cases = await readCases(ctx.runDir)
  if (!cases.some((c) => c.caseId === caseId)) return { error: { exitCode: 1, error: 'CASE_NOT_FOUND', message: `no case ${caseId} in ${ctx.runDir}` } }
  const inputs = await readActionInputs({ runDir: ctx.runDir, run, cases, dataRoot: ctx.dataRoot })
  const [bad] = inputs.invalid
  if (bad) return { error: { exitCode: 1, error: `INVALID_${bad.registry.toUpperCase()}`, path: bad.path, errors: bad.errors } }
  const kase = withIndicators(withHandChecks(cases, run.hand?.results ?? []), inputs, ctx.profile).find((c) => c.caseId === caseId)
  return { kase, inputs }
}

/** Under a scheduled session (AUTOMATION_REVIEW_SESSION_CASE, set by scheduled.sh) every other case is refused. */
export const sessionCaseError = (env, caseId) => {
  const session = env?.AUTOMATION_REVIEW_SESSION_CASE
  return session && session !== caseId
    ? { exitCode: 1, error: 'SESSION_CASE', message: `${caseId} is not this session's case (${session})` }
    : null
}
