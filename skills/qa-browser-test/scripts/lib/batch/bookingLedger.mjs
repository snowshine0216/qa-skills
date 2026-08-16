// IMPORTANT 3 (post-checklist-3 review) — the sibling artifact that makes a booked attempt
// recoverable after a crash INSIDE dispatch-batch's booking loop.
//
// dispatchBatch writes the launch manifest before it books, which is the right ordering for
// a crash BEFORE the first booking. But a crash BETWEEN bookings leaves unit 1 booked, and
// the retry rebuilds the manifest from the now-NARROWER pending set — so unit 1 ends up with
// a spent, irreversible attempt and no launch request anywhere on disk, reporting only as
// `already_dispatched` (markUnitDispatched writes scenario_start AND spawn before anything is
// actually spawned, so events cannot tell "booked" from "running"). The window is real:
// markUnitDispatched mkdirs, reads JSON, and calls countFindings on the strategy-test run
// dir, whose tracker rethrows every non-ENOENT error — ESTALE/EIO on a wedged NFS mount is a
// documented failure mode here.
//
// This ledger is written BEFORE each markUnitDispatched call, never after: a crash in that
// gap leaves a ledger entry for an attempt that was never booked (harmless — the unit is
// still pending and is re-booked, replacing its entry), whereas writing after would lose
// exactly the booking this exists to preserve. Conservative in the safe direction.
//
// Entries are keyed by (unit_id, generation) and carry the FULL launch request — including
// the prompt — so a booked attempt always has a launchable artifact on disk even after the
// launch manifest has been narrowed by a later round.
import { join } from 'node:path'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'

export const BOOKING_LEDGER_LAYOUT_VERSION = 1

export function bookingLedgerPath(runDir) {
  return join(runDir, 'batches', 'booked_attempts.json')
}

// Pure: the (unit_id, generation) identity a ledger entry is keyed by — the same pair
// dispatchBatch's own `isAlreadyDispatched` matches a scenario_start event on.
function bookingKey(entry) {
  return `${entry.unit_id}::${entry.generation}`
}

// Pure: upsert one booking, replacing any prior entry for the same (unit_id, generation)
// and preserving the order of the rest. Never mutates its input.
export function mergeBooking(entries, entry) {
  const key = bookingKey(entry)
  return [...entries.filter((e) => bookingKey(e) !== key), entry]
}

// Pure: a manifest request's unit id. Batch manifests decorate each request with
// `scenario_id`; the single-scenario shape does not, but every request always carries
// QA_BROWSER_UNIT_ID in its dispatch env (scenarioRunner.mjs#buildScenarioManifest).
export function manifestRequestUnitId(request) {
  return request?.scenario_id ?? dispatchOf(request).env?.QA_BROWSER_UNIT_ID ?? null
}

// Pure: every unit id a launch manifest carries, in request order.
export function manifestUnitIds(manifest) {
  const requests = Array.isArray(manifest?.requests) ? manifest.requests : []
  return requests.map(manifestRequestUnitId).filter((id) => typeof id === 'string')
}

// Pure: the one request in `manifest` that belongs to `unitId`, or null.
export function manifestRequestFor(manifest, unitId) {
  const requests = Array.isArray(manifest?.requests) ? manifest.requests : []
  return requests.find((r) => manifestRequestUnitId(r) === unitId) ?? null
}

/**
 * Pure: booked attempts that are NOT represented in the launch manifest currently on disk
 * and have not since committed — i.e. "booked, never launched", the state that is otherwise
 * indistinguishable from "spawned and running". Deduplicated, in ledger order.
 */
export function bookedNotLaunched(entries, { launchedUnitIds, committedUnitIds }) {
  const orphaned = entries
    .filter((e) => !launchedUnitIds.has(e.unit_id) && !committedUnitIds.has(e.unit_id))
    .map((e) => e.unit_id)
  return [...new Set(orphaned)]
}

// I/O: the ledger's entries, or [] when it does not exist yet / is structurally unusable.
export async function readBookingLedger(runDir) {
  const record = await readJson(bookingLedgerPath(runDir), null)
  return Array.isArray(record?.entries) ? record.entries : []
}

/**
 * I/O: record ONE booking, atomically. Called immediately BEFORE markUnitDispatched (see
 * module header for why the ordering is not the other way round).
 */
export async function recordBooking(runDir, entry) {
  const entries = mergeBooking(await readBookingLedger(runDir), entry)
  await writeJsonAtomic(bookingLedgerPath(runDir), {
    layout_version: BOOKING_LEDGER_LAYOUT_VERSION,
    entries,
  })
  return entries
}
