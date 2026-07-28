// PURE: stop a validation loop that is provably not converging.
//
// The 2026-07-27 BCIN-8194 pilot's phase 5a rejected twice with 22 violations
// that no phase-5a round can clear. Both offending gates read
// coverage_spine.json and the coverage ledger, and NEITHER reads the reviewer's
// output — so the reviewer fixed the three validators it could reach and round 2
// came back with the other 22 byte-identical. The attempts cap is 5; the loop
// would have spent three more ~250K-token rounds re-deriving the same list before
// halting with a message no more useful than this one.
//
// The rule is deliberately conservative: only an EXACTLY reproduced failure set
// halts. Clearing even one failure is progress, and a converging loop must be
// allowed to run to the cap — a premature halt on a slow-but-real convergence
// would be a worse failure than the one this prevents.
import { createHash } from 'node:crypto'

export const UNSATISFIABLE_LOOP_MARKER = 'HALT_VALIDATION_UNSATISFIABLE'

/**
 * Pure: an order-independent, duplicate-collapsing signature of a failure set.
 *
 * Order-independent because a reviewer re-reporting the same findings in a
 * different sequence has made no progress, and a signature that said otherwise
 * would let the loop run on forever by shuffling.
 */
export function failureSetSignature(failures) {
  const unique = [...new Set((failures ?? []).map((f) => String(f)))].sort()
  return createHash('sha256').update(unique.join('\n')).digest('hex')
}

/**
 * Pure: did this round reproduce the previous one exactly?
 *
 * An empty failure list is never a repeat — that is a PASS, and the caller does
 * not reach this code path with one.
 */
export function isUnsatisfiableRepeat({ previousSignature, failures }) {
  if (!previousSignature) return false
  if ((failures ?? []).length === 0) return false
  return failureSetSignature(failures) === previousSignature
}

/** Pure: the halt block. */
export function renderUnsatisfiableLoopHalt({ phaseId, attempt, failures }) {
  return [
    UNSATISFIABLE_LOOP_MARKER,
    `PHASE: ${phaseId}`,
    `ROUND: ${attempt} reproduced round ${Number(attempt) - 1}'s failures exactly — not one was cleared.`,
    'REASON: a validation gate that reads only frozen inputs (the coverage spine, the coverage',
    '  ledger) cannot be satisfied by anything the reviewing subagent writes. Another round would',
    '  re-derive this identical list at full token cost and halt on the attempts cap instead.',
    'UNCHANGED FAILURES:',
    ...failures.map((failure) => `  - ${failure}`),
    'NEXT_ACTION: fix the INPUT these gates read, then --resume. A bare --resume will not help:',
    '  it re-runs the same round against the same frozen inputs and lands here again.',
    '  For risk-coordinate failures see context/unsatisfiable_risk_coordinates_<KEY>.json;',
    '  for spine failures correct coverage_spine.json through the phase-2.5 attempts path.',
  ].join('\n')
}
