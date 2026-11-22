// Plain-value checks for the usage source (SPEC-stage-2-receipts §4.2, "Only plain values are
// stored"). Pure. Only numbers, model ids, session ids and fixed strings may reach the ledger, so
// every timestamp, model id and session id read from a stamp, log, receipt or cache passes here.
// The model-id check itself lives in lib (lib/run-trace/usage/modelId.mjs), shared with the transcript reader.
import { isModelId } from '../../../../../../lib/run-trace/usage/modelId.mjs'

export { isModelId }

// Strict ISO-8601 UTC, as `Date.prototype.toISOString` writes it (milliseconds optional).
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/
const SAFE_SESSION_ID = /^[A-Za-z0-9._-]{1,128}$/

export const MODEL_ID_INVALID = 'MODEL_ID_INVALID'

export const isIsoUtc = (v) => typeof v === 'string' && ISO_UTC.test(v) && !Number.isNaN(Date.parse(v))

export const modelIdOrNull = (v) => (isModelId(v) ? v : null)

export const isSafeSessionId = (id) => typeof id === 'string' && SAFE_SESSION_ID.test(id)
