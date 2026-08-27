import { readFile, stat } from 'node:fs/promises'

export const SILENT_CHILD_STALL_MS = 45 * 60_000

const toMilliseconds = (value) => {
  const milliseconds = Date.parse(String(value ?? ''))
  return Number.isFinite(milliseconds) ? milliseconds : null
}

const resultInvalid = (detail) => ({ valid: false, code: 'RESULT_INVALID', detail })

function validateDocument(text, validate, decode) {
  let value
  try {
    value = decode(text)
  } catch (error) {
    return { parsed: false, validation: resultInvalid(error.message) }
  }
  const assessed = validate(value)
  const valid = assessed?.valid ?? assessed?.isValid ?? false
  return {
    parsed: true,
    validation: valid ? { ...assessed, valid: true } : { ...assessed, valid: false, code: 'RESULT_INVALID' },
  }
}

const observation = ({ kind, outputPath, completedAt = null, size = null, mtimeMs = null, validation = null }) => ({
  kind, outputPath, completedAt, size, mtimeMs, validation,
})

export async function observeOutput({ outputPath, dispatchedAt, observedAt, validate, decode = JSON.parse, fenceByDispatch = false }) {
  const observedMs = toMilliseconds(observedAt)
  const dispatchedMs = toMilliseconds(dispatchedAt)
  let fileStat
  try {
    fileStat = await stat(outputPath)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    const stalled = observedMs !== null && dispatchedMs !== null
      && observedMs - dispatchedMs >= SILENT_CHILD_STALL_MS
    return observation({
      kind: stalled ? 'stalled' : 'missing', outputPath,
      completedAt: stalled ? new Date(observedMs).toISOString() : null,
    })
  }

  const completedAt = new Date(fileStat.mtimeMs).toISOString()
  if (fenceByDispatch && dispatchedMs !== null && fileStat.mtimeMs < dispatchedMs) {
    const stalled = observedMs !== null && observedMs - dispatchedMs >= SILENT_CHILD_STALL_MS
    return observation({
      kind: stalled ? 'stalled' : 'missing', outputPath,
      completedAt, size: fileStat.size, mtimeMs: fileStat.mtimeMs,
    })
  }
  const ageMs = observedMs === null ? 0 : observedMs - fileStat.mtimeMs
  const { parsed, validation } = validateDocument(await readFile(outputPath, 'utf8'), validate, decode)
  if (validation.valid) {
    return observation({ kind: 'valid', outputPath, completedAt, size: fileStat.size, mtimeMs: fileStat.mtimeMs, validation })
  }
  const kind = ageMs >= SILENT_CHILD_STALL_MS ? 'stalled' : (parsed ? 'invalid' : 'changing')
  return observation({ kind, outputPath, completedAt, size: fileStat.size, mtimeMs: fileStat.mtimeMs, validation })
}
