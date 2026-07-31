import { readJson } from '../../../../lib/json-io.mjs'

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const isStringArray = (value) => Array.isArray(value) && value.every((item) => typeof item === 'string')
const isStringRecord = (value) => isPlainObject(value) && Object.values(value).every((item) => typeof item === 'string')

const hasNarrativeShape = (value) => (
  isStringRecord(value.root_cause_by_file)
  && isStringArray(value.cross_run_observations)
  && isStringArray(value.retry_ceiling_flags)
)

export async function readNarrativeSidecar(narrativePath, expectedDigest) {
  let value
  try {
    value = await readJson(narrativePath, null)
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    console.warn(`[narrative] ${error.message} — treating as not yet produced`)
    return { present: false, narrative: null }
  }
  if (value === null) return { present: false, narrative: null }
  if (!isPlainObject(value)) {
    console.warn(`[narrative] malformed narrative JSON at ${narrativePath} (expected a plain object) — treating as not yet produced`)
    return { present: false, narrative: null }
  }
  if (value.input_digest !== expectedDigest) {
    console.warn(`[narrative] stale narrative at ${narrativePath}: input digest does not match the current artifact snapshot — redispatching`)
    return { present: false, narrative: null }
  }
  if (!hasNarrativeShape(value)) {
    console.warn(`[narrative] malformed narrative JSON at ${narrativePath} (required narrative fields have invalid or missing types) — treating as not yet produced`)
    return { present: false, narrative: null }
  }
  return { present: true, narrative: value }
}
