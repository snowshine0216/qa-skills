// Hand-check batches (SPEC-hand-check "Clarified (2026-11-22): batches, not a cap"), pure.
// Every runnable check is selected; `hand` splits them, in dispatch order, into batches of
// handCheck.maxCases (alias batchSize) and writes one manifest per batch: batch 1 is
// hand/manifest.json, batch n hand/manifest-batch-<n>.json. run.json hand keeps
//   batches: [{ manifest, manifestSha256, caseIds }], batch (1-based, the one awaiting outputs),
//   manifest + manifestSha256 (that batch's), recorded (the scrubbed results of finished batches).
// hand-resume records a batch (with its own one-retry round), then advances to the next one, or,
// on the last batch or under --finalize, finishes; checks of batches never dispatched are listed
// `Deferred (finalized)`. A run recorded before batches (no `batches`) is one batch of every
// selected check and keeps its own selection.deferred entries.
import { HAND_MANIFEST_FILE } from './manifest.mjs'
import { HAND_RETRY_MANIFEST_FILE } from './retry.mjs'

/** The items in order, in chunks of `size`. */
export const splitBatches = (items, size) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size))

/** The run-relative manifest of batch `n` (1-based). */
export const batchManifestFile = (n) => (n === 1 ? HAND_MANIFEST_FILE : `hand/manifest-batch-${n}.json`)

/** The run-relative retry manifest of batch `n` (1-based). */
export const retryManifestFile = (n) => (n === 1 ? HAND_RETRY_MANIFEST_FILE : `hand/manifest-batch-${n}-retry.json`)

const currentIndex = (hand) => hand.batch ?? 1
const selectedIds = (hand) => (hand.selection?.selected ?? []).map((s) => s.caseId)

/** The caseIds of the batch awaiting outputs. */
export const batchCaseIds = (hand) => hand.batches?.[currentIndex(hand) - 1]?.caseIds ?? selectedIds(hand)

/** The position of the batch awaiting outputs: { index, of }. */
export const batchInfo = (hand) => ({ index: currentIndex(hand), of: hand.batches?.length ?? 1 })

/** The batch after the current one, or null. */
export const nextBatch = (hand) => hand.batches?.[currentIndex(hand)] ?? null

/** The hand record moved to the next batch, the current batch's results kept in `recorded`. */
export const advancedHand = (hand, checked) => {
  const { retry, ...rest } = hand
  const next = nextBatch(hand)
  return { ...rest, batch: currentIndex(hand) + 1, manifest: next.manifest, manifestSha256: next.manifestSha256, recorded: [...(hand.recorded ?? []), ...checked] }
}

/** The checks of batches never dispatched, as `Deferred (finalized)` entries (a pre-batch run: its own deferred). */
export const finalizedDeferred = (hand) => {
  const later = new Set((hand.batches ?? []).slice(currentIndex(hand)).flatMap((b) => b.caseIds))
  const finalized = (hand.selection?.selected ?? []).filter((s) => later.has(s.caseId)).map((s) => ({ ...s, reason: 'finalized' }))
  return [...(hand.selection?.deferred ?? []), ...finalized]
}
