// I/O edge: read the operator's request off disk and hand it to the pure model.
//
// A FILE rather than an argument, because an operator prompt is multi-line and
// full of the characters a shell argument mangles — quotes, URLs with `&`,
// newlines, backticks. run.sh exports FQPO_REQUEST_FILE; nothing is passed
// through argv, so nothing has to survive two levels of quoting.
//
// NEVER FAILS THE RUN. A request file that is missing or unreadable is a
// capture gap, not a pipeline fault: the run's job is to build a QA plan, and
// refusing to start because the instrumentation could not read a sidecar would
// make the observability layer the thing that breaks runs. The gap is reported
// on stdout with the errno and the run continues — and the dashboard then says
// the prompt was not captured, which is true.
//
// ONE EXCEPTION FAILS CLOSED. Once a request is captured, its OP- checks are
// plan requirements, not instrumentation: if context/operator_checks_<KEY>.json
// cannot be written, phase 0 halts with OPERATOR_CHECKS_WRITE_FAILED (exit 15)
// rather than run on and silently drop them.
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { nowIso } from '../../../../../lib/json-io.mjs'
import { applyOperatorRequest } from '../../../../../lib/run-trace/operatorRequest.mjs'
import { writeOperatorChecks } from './operatorChecks.mjs'

export const REQUEST_FILE_ENV = 'FQPO_REQUEST_FILE'

const describe = (error) => `${error?.code ?? error?.name ?? 'Error'}: ${error?.message ?? String(error)}`

/** Phase 0 halts (fail closed) when the OP- checks cannot be persisted. */
export const OPERATOR_CHECKS_WRITE_FAILED_EXIT = 15

function operatorChecksWriteError(runDir, featureId, cause) {
  const file = join(runDir, 'context', `operator_checks_${featureId}.json`)
  const error = new Error(`OPERATOR_CHECKS_WRITE_FAILED: could not write ${file} (${describe(cause)}). The operator checks in the request would be lost, so phase 0 stops. Fix the run directory (permissions, disk space) and re-run.`)
  error.code = OPERATOR_CHECKS_WRITE_FAILED_EXIT
  return error
}

/**
 * Effect: apply the operator's request to `task` and `run` in place.
 *
 * In place because every caller in runPhase0 mutates the loaded state and then
 * saves it once; returning fresh objects here would need the whole surrounding
 * function converted, and a half-converted one silently drops a field.
 *
 * Returns `{ captured, reason }` so a caller can log it. A missing or unreadable
 * request is a reported gap, never a throw. Throws an Error with code
 * OPERATOR_CHECKS_WRITE_FAILED_EXIT (15) when the request's operator checks
 * cannot be written (needs `runDir`).
 */
export async function captureOperatorRequest(task, run, { env = process.env, io = console, runDir = null, featureId = task.feature_id } = {}) {
  const path = String(env[REQUEST_FILE_ENV] || '').trim()
  if (!path) return { captured: false, reason: `no ${REQUEST_FILE_ENV} was set; the operator prompt was not captured for this run` }

  let text
  try {
    text = await readFile(path, 'utf8')
  } catch (error) {
    const reason = `could not read the operator request at ${path} (${describe(error)}); the prompt was not captured`
    io.log(`WARN [operator-request] ${reason}`)
    return { captured: false, reason }
  }

  const result = applyOperatorRequest(task, run, text, { capturedAt: nowIso(), source: path })
  if (result.applied) {
    Object.assign(task, { raw_user_request_text: result.task.raw_user_request_text })
    Object.assign(run, { operator_request: result.run.operator_request })
    // US 3/14: OP- checks named in the request become outline evidence.
    if (runDir) await writeOperatorChecks({ runDir, featureId, text: task.raw_user_request_text, io }).catch((error) => { throw operatorChecksWriteError(runDir, featureId, error) })
    return { captured: true, reason: null }
  }

  // Not applied still has something to record: an amendment is a new fact about
  // the run even though it does not change its routing.
  if (result.run?.operator_request) Object.assign(run, { operator_request: result.run.operator_request })
  if (result.reason) io.log(`[operator-request] ${result.reason}`)
  return { captured: false, reason: result.reason }
}
