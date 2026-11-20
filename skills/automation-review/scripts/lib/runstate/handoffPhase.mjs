// Handoff phase (SPEC-handoff): rendered → handed-off. Reads the run's case files and the data-root
// approvals registry (an invalid registry stops with exit 1 before anything is written; the state
// stays rendered), builds the packets (handoff/packets.mjs) with the rule pack's permission
// patterns, writes handoff/ (packets + QUEUE.md) and records run.handoff and the `handoff` phase.
// refreshHandoff (after `approve`) rebuilds the packets the same way with no state change and no
// trace record. Nothing is sent, filed or fixed.
import { join } from 'node:path'
import { HANDOFF_DIR, readApprovals, writeHandoffFiles } from '../handoff/io.mjs'
import { RUN_GATE_PARAMS, TARGETS } from '../handoff/gate.mjs'
import { buildPackets } from '../handoff/packets.mjs'
import { QUEUE_FILE, queueMarkdown } from '../handoff/queue.mjs'
import { phaseTracer } from './measure.mjs'
import { readCases } from './runFiles.mjs'
import { addErrors, addPhase, transition, withFields } from './state.mjs'
import { dataRootOf } from './dataRoot.mjs'

const isoNow = (clock) => clock().toISOString().replace(/\.\d{3}Z$/, 'Z')

// The run folder is <dataRoot>/output/automation-review/<profile>/<folder>.

const recordOf = (packets, generatedAt) => {
  const ready = packets.filter((p) => p.ready).length
  return {
    queue: `${HANDOFF_DIR}/${QUEUE_FILE}`, packets: packets.length, ready, waiting: packets.length - ready,
    byTarget: Object.fromEntries(TARGETS.map((t) => [t, packets.filter((p) => p.target === t).length])), generatedAt,
  }
}

/**
 * Build and write handoff/ for a run. I/O edge.
 * @param {{ runDir, clock, profile, dataRoot?, env? }} ctx (dataRoot defaults to the env's data root, never the run path)
 * @returns {Promise<{ record, queuePath, queue, entries } | { error }>}
 */
export const writeHandoff = async (ctx, run, { patterns }) => {
  const approvals = await readApprovals(ctx.dataRoot ?? dataRootOf(ctx.env))
  if (!approvals.ok) return { error: { exitCode: 1, error: 'INVALID_APPROVALS', path: approvals.path, errors: approvals.errors } }
  const createdAt = isoNow(ctx.clock)
  const cases = await readCases(ctx.runDir)
  const out = buildPackets(cases, { runId: run.runId, profile: ctx.profile, patterns, params: RUN_GATE_PARAMS, approvals: approvals.approvals, createdAt })
  if (out.errors.length > 0) return { error: { exitCode: 1, error: 'HANDOFF_FAILED', errors: out.errors } }
  const queue = queueMarkdown(run.runId, out.packets)
  const written = await writeHandoffFiles(ctx.runDir, out.packets, queue)
  const entries = out.packets.map(({ target, slug, caseIds, ready, waitingFor }) => ({ target, slug, caseIds, ready, waitingFor }))
  return { record: recordOf(out.packets, createdAt), queuePath: written.queuePath, queue, entries }
}

const reportOf = (w) => ({ packets: w.record.packets, ready: w.record.ready, waiting: w.record.waiting, byTarget: w.record.byTarget, queue: w.queuePath })

/** @returns {Promise<{ run, report } | { run, error }>} */
export const handoffPhase = async (ctx, run, { patterns }) => {
  const trace = phaseTracer(ctx.runDir, run.runId)
  const startedAt = isoNow(ctx.clock)
  trace('handoff', 'open', startedAt)
  const w = await writeHandoff(ctx, run, { patterns })
  if (w.error) {
    trace('handoff', 'fail', isoNow(ctx.clock), w.error.error)
    return { run: addErrors(run, [`handoff: ${w.error.error}`]), error: w.error }
  }
  const endedAt = isoNow(ctx.clock)
  trace('handoff', 'close', endedAt)
  const next = transition(withFields(addPhase(run, { name: 'handoff', startedAt, endedAt }), { handoff: w.record }), 'handed-off', isoNow(ctx.clock))
  if (!next.ok) throw new Error(next.error)
  return { run: next.run, report: reportOf(w) }
}

/** Rebuild handoff/ for a handed-off run (after an approval): no state change, no trace record. */
export const refreshHandoff = async (ctx, run, { patterns }) => {
  const w = await writeHandoff(ctx, run, { patterns })
  if (w.error) return { run, error: w.error }
  return { run: withFields(run, { handoff: w.record }), report: reportOf(w), queue: w.queue, entries: w.entries }
}
