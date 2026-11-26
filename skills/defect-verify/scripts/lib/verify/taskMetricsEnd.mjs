// The metrics part of `end` (SPEC D5): gather run files, price each attempt through the shared
// costSession, write one defect_verification record. Never throws: problems are warning text.
//   deps: readTrace, loadSession, readJson(path) (throws if absent), readText(path), isFile(path), listDir(path),
//         costSession(args), writeTaskMetrics(runDir, record), now(), skillMdPath, projectsDir,
//         sessionPeers({ runDir, sessionId }) -> other run dirs stamped by the same session (optional; [] = single run)
// A batch run (peers present) is priced on its own share (runShare.mjs), never the whole session window.
import { join } from 'node:path'
import { attemptWindows, buildDefectRecord, harnessVersionOf, verdictOf } from './taskMetrics.mjs'
import { parseRunDir } from './runDir.mjs'
import { runShareCosts, stepWindowsOf } from './runShare.mjs'
import { batchRestUsage, buildBatchRecord, firstRunOf, subagentOwners } from './batchRecord.mjs'
import { costSessionUsage } from '../../../../../lib/task-metrics/cost.mjs'

const FILES = Object.freeze(['trace.jsonl', 'cost_report.json', 'cost_report.md', 'results.md', 'results.json', 'inclusion.json', 'comment.json', 'apply.json'])
const IMAGE = /\.(png|jpe?g)$/i

const tryOr = (fn, fallback) => {
  try {
    return fn()
  } catch {
    return fallback
  }
}

const evidenceOf = (runDir, deps) => [
  ...FILES.filter((f) => deps.isFile(join(runDir, f))),
  ...deps.listDir(join(runDir, 'screenshots')).filter((f) => IMAGE.test(f)).sort().map((f) => `screenshots/${f}`),
]

const costsOf = (windows, session, deps) =>
  windows.map((w) => (session.sessionId
    ? deps.costSession({ sessionId: session.sessionId, since: w.startedAt, until: w.endedAt, projectsDir: deps.projectsDir })
    : { transcriptFound: false, reason: 'NO_SESSION' }))

const peersOf = (runDir, session, deps) => (session.sessionId && deps.sessionPeers ? deps.sessionPeers({ runDir, sessionId: session.sessionId }) : [])

const batchRunsOf = async ({ runDir, trace, peers, nowMs }, deps) => [{ id: runDir, windows: stepWindowsOf(trace, nowMs) }]
  .concat(await Promise.all(peers.map(async (dir) => ({ id: dir, windows: stepWindowsOf(await deps.readTrace(dir), nowMs) }))))

// The usage no run owns, priced; unavailable when the session was not measured.
const restCost = async ({ session, runs }, deps) => {
  if (!session.main?.measured) return { transcriptFound: false, reason: session.main?.reason ?? 'NOT_MEASURED' }
  const views = Object.fromEntries(await Promise.all(runs.map(async (r) => [r.id, await deps.loadSession(r.id)])))
  const usage = batchRestUsage({ main: session.main.usage, subagents: session.subagents, owners: subagentOwners(views, runs), runs })
  return { transcriptFound: true, ...costSessionUsage(usage) }
}

// Rewritten by every batch run's end, so it does not matter which end runs last.
const writeBatchRecord = async ({ runs, session, nowIso, harnessVersion }, deps) => {
  const first = firstRunOf(runs)
  const record = buildBatchRecord({
    sessionId: session.sessionId, runDirs: runs.map((r) => r.id).sort(), firstRunName: parseRunDir(first).run,
    window: { startedAt: session.startedAt ?? nowIso, endedAt: session.endedAt ?? nowIso },
    cost: await restCost({ session, runs }, deps), harnessVersion, recordedAt: nowIso,
    evidence: deps.isFile(join(first, 'trace.jsonl')) ? ['trace.jsonl'] : [],
  })
  deps.writeTaskMetrics(first, record)
}

// Single run: the session window, as before. Batch: each run's own share, plus the batch record.
const attemptCosts = async ({ runDir, trace, windows, session, nowMs }, deps) => {
  const peers = peersOf(runDir, session, deps)
  if (peers.length === 0) return { costs: costsOf(windows, session, deps), runs: null }
  const runs = await batchRunsOf({ runDir, trace, peers, nowMs }, deps)
  return { costs: runShareCosts({ session, selfId: runDir, runs, windows }), runs }
}

const recordOf = async (runDir, deps) => {
  const { key, run } = parseRunDir(runDir)
  const trace = await deps.readTrace(runDir)
  const session = await deps.loadSession(runDir)
  const verdict = verdictOf({ apply: tryOr(() => deps.readJson(join(runDir, 'apply.json')), null), results: tryOr(() => deps.readJson(join(runDir, 'results.json')), null) })
  if (verdict === null) return { skip: 'no verdict recorded (apply.json or results.json)' }
  const opens = trace.filter((r) => r.kind === 'stage' && r.stage === 'read-ticket' && r.lifecycle === 'open').map((r) => r.ts)
  const now = deps.now()
  const nowIso = now.toISOString()
  const startedAt = session.startedAt ?? [...opens].sort()[0] ?? nowIso
  const windows = attemptWindows({ startedAt, endedAt: session.endedAt ?? nowIso, verifyOpens: opens })
  const { costs, runs } = await attemptCosts({ runDir, trace, windows, session, nowMs: now.getTime() }, deps)
  const harnessVersion = harnessVersionOf(tryOr(() => deps.readText(deps.skillMdPath), ''))
  return {
    batch: runs ? { runs, session, nowIso, harnessVersion } : null,
    record: buildDefectRecord({
      key, runName: run, verdict, windows, recordedAt: nowIso, costs, harnessVersion,
      inclusion: tryOr(() => deps.readJson(join(runDir, 'inclusion.json')), null),
      results: tryOr(() => deps.readJson(join(runDir, 'results.json')), null),
      evidence: evidenceOf(runDir, deps),
    }),
  }
}

// → warning text ('' when written).
export const writeEndMetrics = async (runDir, deps) => {
  try {
    const { record, skip, batch } = await recordOf(runDir, deps)
    if (skip) return `defect-verify warning: task metrics not written: ${skip}\n`
    deps.writeTaskMetrics(runDir, record)
    if (batch) await writeBatchRecord(batch, deps)
    return ''
  } catch (err) {
    return `defect-verify warning: task metrics not written: ${err instanceof Error ? err.message : String(err)}\n`
  }
}
