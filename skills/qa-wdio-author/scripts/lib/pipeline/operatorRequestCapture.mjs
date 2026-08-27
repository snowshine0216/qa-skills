import { nowIso } from '../../../../../lib/json-io.mjs'
import { applyOperatorRequest, CAPTURE_FIELD, operatorRequestGap } from '../../../../../lib/run-trace/operatorRequest.mjs'
import { readOperatorFile, OPERATOR_FILE_MAX_BYTES } from '../inputs/readOperatorFile.mjs'

const withGap = (run, reason, source) => ({
  ...run,
  [CAPTURE_FIELD]: operatorRequestGap({ reason, checkedAt: nowIso(), source }),
})

function readFailureDetail(loaded) {
  if (loaded.reason === 'oversize') return 'exceeds the size limit'
  if (loaded.reason === 'not_file') return 'not a regular file'
  if (loaded.reason === 'missing') return 'missing'
  return loaded.reason || 'unreadable'
}

/** Effect: capture --request-file. Never throws; never fails the run. */
export async function captureOperatorRequest(
  run,
  requestFile,
  { maxBytes = OPERATOR_FILE_MAX_BYTES } = {},
) {
  const path = String(requestFile ?? '').trim()
  if (!path) {
    return withGap(run, 'no --request-file was passed; the operator prompt was not captured for this run', null)
  }
  const loaded = await readOperatorFile(path, { maxBytes })
  if (!loaded.ok) {
    const detail = readFailureDetail(loaded)
    return withGap(
      run,
      `could not read the operator request at ${path} (${detail}); the prompt was not captured`,
      path,
    )
  }
  const result = applyOperatorRequest({}, run, loaded.text, { capturedAt: nowIso(), source: path })
  if (!result.run?.operator_request) {
    return withGap(result.run ?? run, result.reason, path)
  }
  return result.run
}
