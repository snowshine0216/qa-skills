// A bot's `receipts/evidence.json` → a stamp (SPEC-by-function §3). Pure.
// Bots write it when the skill's own session stamp is missing (e.g. on cursor). With a session id
// on a runtime the usage readers know, it counts exactly like a stamp. Otherwise it is an
// uncovered run that keeps only its engine and model names: never priced, never guessed.
import { isIsoUtc, isModelId, isSafeSessionId } from './values.mjs'

export const EVIDENCE_FILE = 'evidence.json'
const READABLE_RUNTIMES = new Set(['claude', 'codex', 'grok'])
const ENGINE = /^[a-z0-9-]{1,32}$/

const isTime = (v) => v === null || isIsoUtc(v)

// First failed evidence-specific check → its detail code; null when valid.
export const evidenceDetail = (value) => {
  if (typeof value.engine !== 'string' || !ENGINE.test(value.engine)) return 'ENGINE'
  if (value.sessionId !== null && value.sessionId !== undefined && !isSafeSessionId(value.sessionId)) return 'SESSION_ID'
  if (value.model !== null && value.model !== undefined && !isModelId(value.model)) return 'MODEL'
  if (!isTime(value.startedAt ?? null) || !isTime(value.endedAt ?? null)) return 'TIME'
  return null
}

export const evidenceStamp = (value, runDir) => {
  const { skill, engine, sessionId = null, model = null, startedAt = null, endedAt = null } = value
  if (sessionId && READABLE_RUNTIMES.has(engine)) return { skill, runtime: engine, sessionId, startedAt, endedAt, runDir }
  return { skill, runtime: 'unknown', sessionId: null, engine, model, startedAt, endedAt, runDir }
}
