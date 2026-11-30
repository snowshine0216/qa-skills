// The metrics part of `end` (SPEC D5, SPEC-verify-metrics V1/V2): gather run files, price the run's
// usage once (runUsage.mjs) into attempts and steps (runSteps.mjs), add the stage facts (stageFacts.mjs),
// write one defect_verification record. Never throws: problems are warning text. A run with no verdict
// that build-inclusion stopped (AWAIT_ENV_UPGRADE, WAITING_FOR_BUILD) is recorded as SKIPPED (V3); one with no
// ready env and the fallback off is recorded as NO_ENV (defect-verify-verdicts V5).
//   deps: readTrace, loadSession (loadSessionUsage), readJson(path) (throws if absent), readText(path), isFile(path),
//         listDir(path), writeTaskMetrics(runDir, record), now(), skillMdPath,
//         sessionPeers({ runDir, sessionId }) -> other run dirs stamped by the same session (optional; [] = single run),
//         readEffort(runDir) -> { entries, errors } (lib/task-metrics; optional; absent = no owner minutes)
// The owner's gate minutes (runEffort.mjs, V5): a run record sums its folder's log; the batch round goes to verify_batch.
// A single run prices the session usage inside its stamp window; a batch run (peers present) prices its
// own share (runShare.mjs), never the whole session window.
import { join } from 'node:path'
import { attemptWindows, buildDefectRecord, harnessVersionOf, outcomeOf } from './taskMetrics.mjs'
import { parseRunDir } from './runDir.mjs'
import { runShareUsage, stepWindowsOf } from './runShare.mjs'
import { attemptCostsOf, runEffortLevelOf, singleRunUsage } from './runUsage.mjs'
import { runStepsOf } from './runSteps.mjs'
import { stageFactsOf } from './stageFacts.mjs'
import { artifactGaps, renderGapWarning, traceGaps } from './traceGaps.mjs'
import { batchRestUsage, batchWindowOf, buildBatchRecord, firstRunOf, subagentOwners } from './batchRecord.mjs'
import { batchEffortOf, readRunEffort, runEffortOf } from './runEffort.mjs'
import { readRunMode } from './runMode.mjs'
import { costSessionUsage } from '../../../../../lib/task-metrics/cost.mjs'

const FILES = Object.freeze(['trace.jsonl', 'cost_report.json', 'cost_report.md', 'results.md', 'results.json', 'inclusion.json', 'inclusion-original.json', 'cases.json', 'comment.json', 'comment-receipt.json', 'apply.json', 'notify.json'])
const IMAGE = /\.(png|jpe?g)$/i

const tryOr = (fn, fallback) => {
  try {
    return fn()
  } catch {
    return fallback
  }
}

const readArtifacts = (runDir, deps) => {
  const json = (file) => tryOr(() => deps.readJson(join(runDir, file)), null)
  return { apply: json('apply.json'), results: json('results.json'), inclusion: json('inclusion.json'), inclusionOriginal: json('inclusion-original.json'), cases: json('cases.json'), receipt: json('comment-receipt.json'), notify: json('notify.json') }
}

const screenshotsOf = (runDir, deps) => deps.listDir(join(runDir, 'screenshots')).filter((f) => IMAGE.test(f)).sort()

const evidenceOf = (runDir, screenshots, deps) => [...FILES.filter((f) => deps.isFile(join(runDir, f))), ...screenshots.map((f) => `screenshots/${f}`)]

const peersOf = (runDir, session, deps) => (session.sessionId && deps.sessionPeers ? deps.sessionPeers({ runDir, sessionId: session.sessionId }) : [])

const batchRunsOf = async ({ runDir, trace, peers, nowMs }, deps) => [{ id: runDir, windows: stepWindowsOf(trace, nowMs) }]
  .concat(await Promise.all(peers.map(async (dir) => ({ id: dir, windows: stepWindowsOf(await deps.readTrace(dir), nowMs) }))))

const viewsOf = async (runs, deps) => Object.fromEntries(await Promise.all(runs.map(async (r) => [r.id, await deps.loadSession(r.id)])))

// The usage no run owns, priced; unavailable when the session was not measured. A run whose own record
// reads another session (views[id].sessionId) claims none of this one (batchRecord.mjs batchRestUsage).
const restCost = ({ session, runs, views }) => {
  if (!session.main?.measured) return { transcriptFound: false, reason: session.main?.reason ?? 'NOT_MEASURED' }
  const pricedHere = new Set(runs.filter((r) => views[r.id]?.sessionId === session.sessionId).map((r) => r.id))
  const usage = batchRestUsage({ main: session.main.usage, subagents: session.subagents, owners: subagentOwners(views, runs), runs, pricedHere })
  return { transcriptFound: true, ...costSessionUsage(usage) }
}

// Rewritten by every batch run's end: its window is the span of the runs' stamp windows (batchWindowOf),
// so it does not matter which end runs last or when. → effort warning text.
const writeBatchRecord = async ({ runs, session, nowIso, harnessVersion }, deps) => {
  const first = firstRunOf(runs)
  const { entries, warning } = readRunEffort(first, deps)
  const effort = batchEffortOf(entries)
  const views = await viewsOf(runs, deps)
  const span = batchWindowOf(runs.map((r) => views[r.id]).filter((v) => v?.sessionId === session.sessionId))
  const record = buildBatchRecord({
    sessionId: session.sessionId, runDirs: runs.map((r) => r.id).sort(), firstRunName: parseRunDir(first).run,
    window: { startedAt: span.startedAt ?? session.startedAt ?? nowIso, endedAt: span.endedAt ?? session.endedAt ?? nowIso },
    cost: restCost({ session, runs, views }), harnessVersion, recordedAt: nowIso, thinkingEffort: session.thinkingEffort ?? null,
    evidence: deps.isFile(join(first, 'trace.jsonl')) ? ['trace.jsonl'] : [], humanMinutes: effort.minutes, effortContext: effort.context,
  })
  deps.writeTaskMetrics(first, record)
  return warning
}

// The usage this run's record prices (runUsage.mjs). Single run: the session inside its stamp window.
// Batch: the run's own share (runShare.mjs), plus the runs that the batch record needs.
const runUsageFor = async ({ runDir, trace, windows, session, nowMs }, deps) => {
  const peers = peersOf(runDir, session, deps)
  if (peers.length === 0) return { run: singleRunUsage({ session, from: windows[0].startedAt, to: windows.at(-1).endedAt }), runs: null }
  const runs = await batchRunsOf({ runDir, trace, peers, nowMs }, deps)
  return { run: runShareUsage({ session, selfId: runDir, runs }), runs }
}

const attemptWindowsOf = (trace, session, nowIso) => {
  const opens = trace.filter((r) => r.kind === 'stage' && r.stage === 'read-ticket' && r.lifecycle === 'open').map((r) => r.ts)
  const startedAt = session.startedAt ?? [...opens].sort()[0] ?? nowIso
  return attemptWindows({ startedAt, endedAt: session.endedAt ?? nowIso, verifyOpens: opens })
}

const recordOf = async (runDir, deps) => {
  const { key, run: runName } = parseRunDir(runDir)
  const trace = await deps.readTrace(runDir)
  const session = await deps.loadSession(runDir)
  const files = readArtifacts(runDir, deps)
  const outcome = outcomeOf(files)
  if (outcome === null) return { skip: 'no verdict recorded (apply.json or results.json)' }
  const { verdict, skipReason } = outcome
  const now = deps.now()
  const nowIso = now.toISOString()
  const windows = attemptWindowsOf(trace, session, nowIso)
  const { run, runs } = await runUsageFor({ runDir, trace, windows, session, nowMs: now.getTime() }, deps)
  const harnessVersion = harnessVersionOf(tryOr(() => deps.readText(deps.skillMdPath), ''))
  const screenshots = screenshotsOf(runDir, deps)
  const { entries, warning } = readRunEffort(runDir, deps)
  const effort = runEffortOf({ entries, trace })
  const mode = readRunMode(runDir, deps)
  return {
    warning, batch: runs ? { runs, session, nowIso, harnessVersion } : null,
    record: buildDefectRecord({
      key, runName, verdict, windows, recordedAt: nowIso, harnessVersion, inclusion: files.inclusion, results: files.results,
      costs: attemptCostsOf({ run, windows }), steps: runStepsOf({ trace, nowMs: now.getTime(), run }), humanMinutes: effort.minutes,
      facts: { mode, effort: runEffortLevelOf(run), ...stageFactsOf({ ...files, trace, screenshotFiles: screenshots.length }), ...traceGaps({ trace, verdict, mode }), ...effort.context, ...(skipReason ? { skip_reason: skipReason } : {}) },
      evidence: evidenceOf(runDir, screenshots, deps), thinkingEffort: session.thinkingEffort ?? null, sessionModel: session.sessionModel ?? null,
    }),
  }
}

const uniqueLines = (...texts) => [...new Set(texts.join('').split('\n').filter(Boolean))].map((l) => `${l}\n`).join('')

// → warning text ('' when written cleanly; an effort-log warning never stops the record).
export const writeEndMetrics = async (runDir, deps) => {
  try {
    const { record, skip, batch, warning } = await recordOf(runDir, deps)
    if (skip) return `defect-verify warning: task metrics not written: ${skip}\n`
    deps.writeTaskMetrics(runDir, record)
    const batchWarning = batch ? await writeBatchRecord(batch, deps) : ''
    return uniqueLines(warning, batchWarning)
  } catch (err) {
    return `defect-verify warning: task metrics not written: ${err instanceof Error ? err.message : String(err)}\n`
  }
}

// → one warning line per artifact in the run folder whose stage the trace never recorded ('' when none). Never throws.
export const endGapWarnings = async (runDir, deps) => {
  try {
    const trace = await deps.readTrace(runDir)
    const files = FILES.filter((f) => deps.isFile(join(runDir, f)))
    return artifactGaps({ trace, files, screenshots: screenshotsOf(runDir, deps).length }).map(renderGapWarning).join('')
  } catch (err) {
    return `defect-verify warning: trace gaps not checked: ${err instanceof Error ? err.message : String(err)}\n`
  }
}
