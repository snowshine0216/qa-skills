// The metrics part of `end` (SPEC D5): gather run files, price each attempt through the shared
// costSession, write one defect_verification record. Never throws: problems are warning text.
//   deps: readTrace, loadSession, readJson(path) (throws if absent), readText(path), isFile(path), listDir(path),
//         costSession(args), writeTaskMetrics(runDir, record), now(), skillMdPath, projectsDir
import { join } from 'node:path'
import { attemptWindows, buildDefectRecord, harnessVersionOf, verdictOf } from './taskMetrics.mjs'
import { parseRunDir } from './runDir.mjs'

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

const recordOf = async (runDir, deps) => {
  const { key, run } = parseRunDir(runDir)
  const trace = await deps.readTrace(runDir)
  const session = await deps.loadSession(runDir)
  const verdict = verdictOf({ apply: tryOr(() => deps.readJson(join(runDir, 'apply.json')), null), results: tryOr(() => deps.readJson(join(runDir, 'results.json')), null) })
  if (verdict === null) return { skip: 'no verdict recorded (apply.json or results.json)' }
  const opens = trace.filter((r) => r.kind === 'stage' && r.stage === 'read-ticket' && r.lifecycle === 'open').map((r) => r.ts)
  const nowIso = deps.now().toISOString()
  const startedAt = session.startedAt ?? [...opens].sort()[0] ?? nowIso
  const windows = attemptWindows({ startedAt, endedAt: session.endedAt ?? nowIso, verifyOpens: opens })
  return {
    record: buildDefectRecord({
      key, runName: run, verdict, windows, costs: costsOf(windows, session, deps), recordedAt: nowIso,
      harnessVersion: harnessVersionOf(tryOr(() => deps.readText(deps.skillMdPath), '')),
      inclusion: tryOr(() => deps.readJson(join(runDir, 'inclusion.json')), null),
      results: tryOr(() => deps.readJson(join(runDir, 'results.json')), null),
      evidence: evidenceOf(runDir, deps),
    }),
  }
}

// → warning text ('' when written).
export const writeEndMetrics = async (runDir, deps) => {
  try {
    const { record, skip } = await recordOf(runDir, deps)
    if (skip) return `defect-verify warning: task metrics not written: ${skip}\n`
    deps.writeTaskMetrics(runDir, record)
    return ''
  } catch (err) {
    return `defect-verify warning: task metrics not written: ${err instanceof Error ? err.message : String(err)}\n`
  }
}
