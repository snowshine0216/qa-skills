// What `hand` selects from (SPEC-hand-check "Selection"), I/O edge. Reads, never writes:
//   - this run's ready qa-test packets (handoff/qa-test/*.json) with their case files;
//   - the open POSSIBLE PROD calls of this profile's earlier runs (outcomes/openCallsIo: ≤ 30 days,
//     nothing settled them, so no conclusive hand verdict) with the earlier run's case file and its
//     qa-test packet, or, for a run handed off before packets existed, a packet built from that
//     case with the current pack's permission patterns. Grok calls have no case file: not selected.
//     Owner decision A (#1263): a call with a clearance Outcome (ctx.outcomes, read by the caller) is
//     not read at all and is returned in `cleared` (select.mjs splitCleared); ctx.includeCleared
//     (`hand --include-cleared`) keeps one whose spec did not change.
//     F1e: each such call is re-resolved with the current resolver from that run's saved console and
//     spec sources (reresolveIo.mjs; a URL helper it did not save is read from the test repo, and the
//     files used are saved into this run: `sources`); unusable sources keep the stored resolution
//     with a warning.
//     A call decided as already checked (R-HAND: hand FAIL PRODUCT in the window; R-DUP: a duplicate of a checked
//     failure, SPEC-duplicates-and-login D1) is not checked again: skipped with a note.
//   - approvals.jsonl (hand-action approvals; invalid → the caller stops with exit 1).
import { basename, dirname, join } from 'node:path'
import { runIdOfCaseId, slug } from '../../../../../lib/qa-review/index.mjs'
import { readApprovals } from '../handoff/io.mjs'
import { buildPacket } from '../handoff/packets.mjs'
import { loadOpenCalls } from '../outcomes/openCallsIo.mjs'
import { readJsonOrNull } from '../runstate/runFiles.mjs'
import { listNames } from '../runstate/runFolder.mjs'
import { reresolveEarlier } from './reresolveIo.mjs'
import { splitCleared } from './select.mjs'
import { DECIDED_BY as DUPLICATE } from '../rules/duplicate.mjs'
import { DECIDED_BY as HAND } from '../rules/hand.mjs'

const ALREADY_CHECKED = Object.freeze([DUPLICATE, HAND])

export const QA_TEST_GATE = Object.freeze({ target: 'qa-test', required: [], satisfied: [] })

const isReady = (p) => p?.kind === 'HandoffPacket' && p.target === 'qa-test' && p.gate.required.every((g) => p.gate.satisfied.includes(g))

/** The folder of a caseId's run: a sibling of `runDir`, or in the legacy profile's own folder (runId `afternoon:<folder>`). */
export const runFolderOf = (runDir, caseId) => {
  const [profileId, folder] = runIdOfCaseId(caseId).split(':')
  const own = dirname(runDir)
  return join(basename(own) === profileId ? own : join(dirname(own), profileId), folder)
}

/** The case file of any caseId of this profile. */
export const caseFileOf = (runDir, caseId) => join(runFolderOf(runDir, caseId), 'cases', `${slug(caseId)}.json`)

const currentItems = async (runDir) => {
  const dir = join(runDir, 'handoff', 'qa-test')
  const names = (await listNames(dir)).filter((n) => n.endsWith('.json')).sort()
  const packets = (await Promise.all(names.map((n) => readJsonOrNull(join(dir, n))))).filter(isReady)
  const kases = await Promise.all(packets.map((p) => readJsonOrNull(caseFileOf(runDir, p.representative))))
  return packets.map((packet, i) => ({ packet, kase: kases[i] })).filter((item) => item.kase !== null)
}

const earlierItem = (runDir, ctx) => async (call) => {
  const kase = await readJsonOrNull(caseFileOf(runDir, call.id))
  if (kase === null) return { warning: `hand: open call ${call.id} skipped: its case file is missing` }
  const by = kase.decision?.decidedBy
  if (ALREADY_CHECKED.includes(by)) return { note: `hand: open call ${call.id} skipped: already checked (${by.slice('rule:'.length)})` }
  const stored = await readJsonOrNull(join(runFolderOf(runDir, call.id), 'handoff', 'qa-test', `${slug(call.id)}.json`))
  if (isReady(stored)) return { item: { kase, packet: stored } }
  const built = buildPacket(kase, QA_TEST_GATE, { runId: call.runId, profile: ctx.profile, patterns: ctx.patterns, createdAt: ctx.createdAt })
  return built.errors.length > 0 ? { warning: `hand: open call ${call.id} skipped: ${built.errors[0]}` } : { item: { kase, packet: built.packet } }
}

/**
 * @param {{ runDir, run, dataRoot, profile, patterns, createdAt, outcomes?, includeCleared?, git? }} ctx (outcomes: the
 *   outcomes.jsonl events the caller read; includeCleared: `hand --include-cleared`; git: the test-repo io, read-only use)
 * @returns {Promise<{ current, earlier, cleared, approvals, warnings, notes, sources } | { error }>}
 */
export const loadHandInputs = async (ctx) => {
  const approvals = await readApprovals(ctx.dataRoot)
  if (!approvals.ok) return { error: { exitCode: 1, error: 'INVALID_APPROVALS', path: approvals.path, errors: approvals.errors } }
  const open = await loadOpenCalls({ dataRoot: ctx.dataRoot, profile: ctx.profile, runId: ctx.run.runId })
  const prod = open.calls.filter((c) => c.origin === 'areview' && c.class === 'POSSIBLE PROD')
  const { calls, cleared } = splitCleared({ calls: prod, outcomes: ctx.outcomes ?? [], includeCleared: ctx.includeCleared === true })
  const read = await Promise.all(calls.map(earlierItem(ctx.runDir, ctx)))
  const fresh = await reresolveEarlier({ ...ctx, items: read.filter((r) => r.item).map((r) => r.item), folderOf: (id) => runFolderOf(ctx.runDir, id), gate: QA_TEST_GATE })
  return {
    current: await currentItems(ctx.runDir),
    earlier: fresh.items,
    cleared,
    approvals: approvals.approvals,
    warnings: [...open.warnings, ...read.filter((r) => r.warning).map((r) => r.warning), ...fresh.warnings],
    sources: fresh.sources,
    notes: [...(open.notes ?? []), ...read.filter((r) => r.note).map((r) => r.note)],
  }
}
