// The ai-missed label writes one saved answer needs (SPEC-stage-3 §4), run after its corrections
// are on disk. `allowed` and `write` are injected I/O; neither can fail the answer: a refusal or an
// error becomes a log record, and the queue then offers Retry.
import { writeRecord } from '../queue/labelWrite.mjs'

// At most this many Jira writes per answer; the rest are logged WRITE_CAP and offered as Retry.
export const MAX_LABEL_WRITES = 20

const PREVIEW = Object.freeze({ ok: false, code: 'PREVIEW_ROOT' })
const CAPPED = Object.freeze({ ok: false, code: 'WRITE_CAP' })

const safeAllowed = (allowed) => {
  try { return allowed() === true } catch { return false }
}

const safeWrite = async (write, key) => {
  try { return await write(key) } catch { return { ok: false, code: 'RUNTIME' } }
}

// Sequential on purpose: one Jira write at a time. → [{ at, key, label, ok, code }].
export const writeLabels = async ({ keys, allowed, write, now }) => {
  if (keys.length === 0) return []
  const permitted = safeAllowed(allowed)
  const written = await keys.slice(0, MAX_LABEL_WRITES).reduce(async (done, key) => {
    const records = await done
    const result = permitted ? await safeWrite(write, key) : PREVIEW
    return [...records, writeRecord({ key, result, at: now() })]
  }, Promise.resolve([]))
  return [...written, ...keys.slice(MAX_LABEL_WRITES).map((key) => writeRecord({ key, result: CAPPED, at: now() }))]
}
