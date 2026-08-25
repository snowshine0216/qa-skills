import { readFile } from 'node:fs/promises'
import { nowIso } from '../../../../../lib/json-io.mjs'
import { applyOperatorRequest, CAPTURE_FIELD, operatorRequestGap } from '../../../../../lib/run-trace/operatorRequest.mjs'

const withGap = (run, reason, source) => ({
  ...run,
  [CAPTURE_FIELD]: operatorRequestGap({ reason, checkedAt: nowIso(), source }),
})

/** Effect: capture --request-file. Never throws; never fails the run. */
export async function captureOperatorRequest(run, requestFile) {
  const path = String(requestFile ?? '').trim()
  if (!path) {
    return withGap(run, 'no --request-file was passed; the operator prompt was not captured for this run', null)
  }
  let text
  try {
    text = await readFile(path, 'utf8')
  } catch (error) {
    const detail = `${error?.code ?? error?.name ?? 'Error'}: ${error?.message ?? String(error)}`
    return withGap(run, `could not read the operator request at ${path} (${detail}); the prompt was not captured`, path)
  }
  const result = applyOperatorRequest({}, run, text, { capturedAt: nowIso(), source: path })
  if (!result.run?.operator_request) {
    return withGap(result.run ?? run, result.reason, path)
  }
  return result.run
}
