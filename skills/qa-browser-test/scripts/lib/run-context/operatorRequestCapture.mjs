// I/O edge: read the operator's request off disk and hand it to the pure model.
//
// The same capture qa-plan-orchestrator does, against the same shared model in
// lib/run-trace/operatorRequest.mjs, so the two skills' run.json files carry an
// identical `operator_request` shape and the dashboard needs one renderer
// rather than one per skill.
//
// One difference from the orchestrator's edge, and it is deliberate: nothing
// here writes `task.raw_user_request_text`. That field exists because
// qa-plan-orchestrator's requestModel.mjs MINES it for seed URLs and issue
// keys; this skill has no such consumer, and creating the field anyway would
// invent a second place a reader might reasonably expect routing to come from.
//
// NEVER FAILS THE RUN. An unreadable request file is a capture gap, not a
// pipeline fault — this skill's job is to execute a QA plan in a browser, and
// an observability sidecar must never be the reason it does not start.
import { readFile } from 'node:fs/promises'
import { nowIso } from '../../../../../lib/json-io.mjs'
import { applyOperatorRequest } from '../../../../../lib/run-trace/operatorRequest.mjs'

export const REQUEST_FILE_ENV = 'QA_BROWSER_REQUEST_FILE'

const describe = (error) => `${error?.code ?? error?.name ?? 'Error'}: ${error?.message ?? String(error)}`

/**
 * Effect: read the request file, if any, and return `{ run, captured, reason }`.
 *
 * Returns a NEW run rather than mutating one, because this skill's pipeline is
 * immutable end to end — every stage takes `state` and returns a new one. An
 * in-place assignment here would be the single mutation in that chain, and the
 * bug it eventually causes (a caller holding the pre-capture object) is exactly
 * the class the immutable style exists to remove.
 *
 * Never throws.
 */
export async function captureOperatorRequest(run, { env = process.env, io = console } = {}) {
  const path = String(env[REQUEST_FILE_ENV] || '').trim()
  if (!path) {
    return { run, captured: false, reason: `no ${REQUEST_FILE_ENV} was set; the operator prompt was not captured for this run` }
  }

  let text
  try {
    text = await readFile(path, 'utf8')
  } catch (error) {
    const reason = `could not read the operator request at ${path} (${describe(error)}); the prompt was not captured`
    io.log(`WARN [operator-request] ${reason}`)
    return { run, captured: false, reason }
  }

  // `{}` for the task half: this skill has no raw_user_request_text consumer,
  // so the model's task output is discarded and only the run record is kept.
  const result = applyOperatorRequest({}, run, text, { capturedAt: nowIso(), source: path })
  if (!result.applied && result.reason) io.log(`[operator-request] ${result.reason}`)
  return { run: result.run, captured: result.applied, reason: result.reason }
}
