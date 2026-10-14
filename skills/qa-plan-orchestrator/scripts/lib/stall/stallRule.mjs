// The stall rule (ADR 0037, issue #958; glossary term **Stall**).
//
// A failure fingerprint is phase + reason code + the sorted set of failing
// finding/checkpoint IDs. When a retry's fingerprint equals the previous
// attempt's, the phase stops retrying and halts with ONE operator question
// naming the decision needed. A different fingerprint keeps going under the
// existing caps; a success clears the record.
//
// The ledger is a small JSON file in the run directory so every phase seam
// (phase 2.5, the spine review, clarification, phase 5b, later the outline
// lock and fan-out parts) can use it without sharing in-memory state.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { OrchestratorSpawnSignal } from '../spawnAgents.mjs'

export const STALL_LEDGER_FILE = 'stall_ledger.json'
export const STALL_EXIT_CODE = 10
// Progress, not failure: a redispatch already made a different attempt.
export const STALL_EXEMPT_CODES = new Set(['SPINE_REVIEW_REDISPATCHED'])
const REASON_RE = /\b([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)\b/
const DIAGNOSTIC_ID_RE = /^\s*-\s+([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+):/gm

/** Pure: the canonical fingerprint string. */
export function failureFingerprint({ phaseId, reasonCode, ids = [] }) {
  const sorted = [...new Set(ids.map(String))].sort()
  return `${phaseId}|${reasonCode || 'UNKNOWN'}|${sorted.join(',')}`
}

/** Pure: first SCREAMING_SNAKE marker in an error message, or UNKNOWN. */
export function reasonCodeOf(error) {
  const text = error instanceof Error ? error.message : String(error ?? '')
  return REASON_RE.exec(text)?.[1] ?? 'UNKNOWN'
}

/** Pure: `- CODE: message` diagnostic lines in a halt text, as IDs. */
export function diagnosticIdsOf(error) {
  const text = error instanceof Error ? error.message : String(error ?? '')
  return [...text.matchAll(DIAGNOSTIC_ID_RE)].map((m) => m[1])
}

const ledgerPath = (runDir) => join(runDir, STALL_LEDGER_FILE)

async function readLedger(runDir) {
  try {
    return JSON.parse(await readFile(ledgerPath(runDir), 'utf8'))
  } catch (error) {
    if (error?.code === 'ENOENT') return {}
    throw error
  }
}

/** Pure: the stall halt error (an operator-ask halt). */
export function stallHaltError({ phaseId, reasonCode, ids, question, attempts }) {
  const lines = [
    'HALT_STALL',
    'HALT_REASON: stall',
    `PHASE: ${phaseId}`,
    `REASON_CODE: ${reasonCode}`,
    `Stall: attempt ${attempts} failed exactly like the attempt before it, so QPO stopped retrying.`,
    ...(ids.length ? ['Failing IDs:', ...ids.map((id) => `  - ${id}`)] : []),
    `QUESTION: ${question}`,
    'NEXT_ACTION: answer the question (or change the input it names), then --resume.',
  ]
  const error = new Error(`${lines.join('\n')}\n`)
  error.name = 'StallHalt'
  error.code = STALL_EXIT_CODE
  error.stall = { phaseId, reasonCode, ids, fingerprint: failureFingerprint({ phaseId, reasonCode, ids }) }
  return error
}

/**
 * Record one failed attempt. Returns the stall halt error when its
 * fingerprint equals the previous attempt's for this phase, else null.
 */
export async function recordFailedAttempt({ runDir, phaseId, reasonCode, ids = [], question }) {
  const sortedIds = [...new Set(ids.map(String))].sort()
  const fingerprint = failureFingerprint({ phaseId, reasonCode, ids: sortedIds })
  const ledger = await readLedger(runDir)
  const previous = ledger[phaseId]
  const attempts = previous?.fingerprint === fingerprint ? (previous.attempts ?? 1) + 1 : 1
  await writeJsonAtomic(ledgerPath(runDir), {
    ...ledger,
    [phaseId]: { fingerprint, reason_code: reasonCode, ids: sortedIds, attempts },
  })
  return attempts >= 2
    ? stallHaltError({ phaseId, reasonCode, ids: sortedIds, question, attempts })
    : null
}

/** A success clears the phase's record so a later failure starts fresh. */
export async function clearStall({ runDir, phaseId }) {
  const ledger = await readLedger(runDir)
  if (!(phaseId in ledger)) return
  const { [phaseId]: _removed, ...rest } = ledger
  await writeJsonAtomic(ledgerPath(runDir), rest)
}

/**
 * Catch-block helper: returns the error to throw. Spawn signals and stall
 * halts pass through untouched; otherwise the failure is recorded and a
 * repeat becomes a stall halt.
 */
export async function applyStallRule({ runDir, phaseId, error, ids, question }) {
  if (error instanceof OrchestratorSpawnSignal || error?.name === 'StallHalt') return error
  const reasonCode = reasonCodeOf(error)
  if (STALL_EXEMPT_CODES.has(reasonCode)) return error
  const stall = await recordFailedAttempt({
    runDir, phaseId, reasonCode,
    ids: ids ?? diagnosticIdsOf(error),
    question: typeof question === 'function' ? question(reasonCode) : question,
  })
  return stall ?? error
}
