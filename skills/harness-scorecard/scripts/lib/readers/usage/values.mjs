// Plain-value checks for the stamps (SPEC-stage-2-receipts §4.2, "Only plain values are stored"). Pure.
// Every timestamp, model id and session id read from a stamp or a bot's evidence.json passes here.
// The model-id check itself lives in lib (lib/run-trace/usage/modelId.mjs).
import { isModelId } from '../../../../../../lib/run-trace/usage/modelId.mjs'

export { isModelId }

// Strict ISO-8601 UTC, as `Date.prototype.toISOString` writes it (milliseconds optional).
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/
const SAFE_SESSION_ID = /^[A-Za-z0-9._-]{1,128}$/

export const isIsoUtc = (v) => typeof v === 'string' && ISO_UTC.test(v) && !Number.isNaN(Date.parse(v))

export const isSafeSessionId = (id) => typeof id === 'string' && SAFE_SESSION_ID.test(id)
